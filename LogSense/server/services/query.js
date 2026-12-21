const { Log, Group } = require("../models");
const { fail } = require("./ingest");
function filter(ws, q) {
  const f = { ws };
  for (const field of ["level", "service", "category", "key", "batch"])
    if (q[field]) f[field] = String(q[field]);
  if (q.q) {
    const re = new RegExp(
      String(q.q)
        .slice(0, 120)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    f.$or = [{ message: re }, { stack: re }];
  }
  for (const [name, op, time] of [
    ["from", "$gte", "00:00:00.000Z"],
    ["to", "$lte", "23:59:59.999Z"],
  ])
    if (q[name]) {
      const d = new Date(q[name] + "T" + time);
      if (isNaN(d)) fail(400, "Invalid date");
      f.at = { ...f.at, [op]: d };
    }
  return f;
}
async function stats(f) {
  const counts = (field) => [
    { $group: { _id: "$" + field, value: { $sum: 1 } } },
    { $sort: { value: -1 } },
  ];
  const error = { $match: { priority: { $gte: 75 } } };
  const [out] = await Log.aggregate([
    { $match: f },
    {
      $facet: {
        levels: counts("level"),
        services: [error, ...counts("service"), { $limit: 15 }],
        categories: [error, ...counts("category")],
        timeline: [
          {
            $group: {
              _id: {
                $dateToString: {
                  date: "$at",
                  format:
                    f.at?.$gte && f.at?.$lte && f.at.$lte - f.at.$gte < 86400000
                      ? "%Y-%m-%d %H:00"
                      : "%Y-%m-%d",
                },
              },
              volume: { $sum: 1 },
              errors: { $sum: { $cond: [{ $gte: ["$priority", 75] }, 1, 0] } },
            },
          },
          { $sort: { _id: -1 } },
          { $limit: 90 },
          { $sort: { _id: 1 } },
        ],
        heat: [
          error,
          {
            $group: {
              _id: { day: { $dayOfWeek: "$at" }, hour: { $hour: "$at" } },
              value: { $sum: 1 },
            },
          },
        ],
        groups: [
          error,
          {
            $group: {
              _id: "$key",
              value: { $sum: 1 },
              first: { $min: "$at" },
              last: { $max: "$at" },
              services: { $addToSet: "$service" },
            },
          },
          { $sort: { value: -1 } },
          { $limit: 100 },
        ],
        totals: [
          error,
          { $group: { _id: "$key", n: { $sum: 1 } } },
          {
            $group: {
              _id: null,
              unique: { $sum: 1 },
              single: { $sum: { $cond: [{ $eq: ["$n", 1] }, 1, 0] } },
            },
          },
        ],
      },
    },
  ]);
  const meta = await Group.find({
    ws: f.ws,
    key: { $in: out.groups.map((g) => g._id) },
  }).lean();
  out.groups = out.groups.map((g) => ({
    ...meta.find((m) => m.key === g._id),
    ...g,
  }));
  out.total = out.levels.reduce((s, r) => s + r.value, 0);
  out.errors = out.categories.reduce((s, r) => s + r.value, 0);
  return out;
}
module.exports = { filter, stats };
