const PDF = require("pdfkit");
const { Log } = require("../models");
const { stats } = require("./query");
async function report(res, f) {
  const data = await stats(f);
  const pdf = new PDF({ size: "A4", margin: 50 });
  res.type("pdf").attachment("LogSense.pdf");
  pdf.pipe(res);
  pdf.fillColor("#135b55").fontSize(26).text("LogSense   /   Analysis report");
  pdf
    .moveDown()
    .fontSize(10)
    .text(new Date().toISOString() + "   |   UTC");
  pdf.text(
    Object.entries(f)
      .filter(([k]) => k !== "ws")
      .map(
        ([k, v]) =>
          k +
          " " +
          (typeof v === "string"
            ? v
            : JSON.stringify(v, (k, x) =>
                x instanceof RegExp ? x.source : x,
              )),
      )
      .join("  ") || "All events",
  );
  pdf
    .moveDown()
    .fontSize(15)
    .text(
      data.total +
        " events   /   " +
        data.errors +
        " errors   /   " +
        (data.totals[0]?.unique || 0) +
        " groups",
    );
  for (const [title, items] of [
    ["Severity", data.levels],
    ["Errors by service", data.services.slice(0, 5)],
  ]) {
    pdf.moveDown().fontSize(13).text(title);
    for (const row of items) {
      const y = pdf.y + 6;
      pdf.rect(245, y, (220 * row.value) / items[0].value, 8).fill("#26ac99");
      pdf
        .fillColor("#193440")
        .fontSize(10)
        .text(String(row._id).slice(0, 25), 50, y)
        .text(String(row.value), 480, y);
      pdf.x = 50;
    }
  }
  pdf.moveDown().fontSize(14).text("Top groups and suggested checks");
  for (const g of data.groups.slice(0, 10)) {
    if (pdf.y > 680) pdf.addPage();
    pdf
      .moveDown()
      .fontSize(11)
      .fillColor("#135b55")
      .text(g.value + " x   " + g.pattern.slice(0, 125));
    pdf
      .fontSize(10)
      .fillColor("#193440")
      .text(g.cause + " (" + g.confidence + "). " + g.steps);
  }
  pdf.end();
}
async function download(res, f, type) {
  const csv = type === "csv",
    keys = ["at", "service", "level", "category", "message", "stack"];
  res.attachment("events." + type);
  res.write(csv ? keys.join(",") + "\r\n" : "[");
  let first = true;
  for await (const row of Log.find(f, keys.join(" ") + " -_id")
    .sort({ at: -1 })
    .lean()
    .cursor()) {
    const chunk = csv
      ? keys
          .map(
            (k) =>
              '"' +
              String(k === "at" ? row.at.toISOString() : row[k] || "")
                .replace(/^([\s]*[=+@-])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(",") + "\r\n"
      : (first ? "" : ",") + JSON.stringify(row);
    if (res.destroyed) break;
    if (!res.write(chunk))
      await new Promise((resolve) => res.once("drain", resolve));
    first = false;
  }
  res.end(csv ? "" : "]");
}
module.exports = { report, download };
