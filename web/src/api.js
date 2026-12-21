import { useEffect, useState } from "react";
export const token = () => sessionStorage.getItem("token");
export const notify = (message) =>
  window.dispatchEvent(new CustomEvent("toast", { detail: message }));
export const params = (values) =>
  new URLSearchParams(Object.entries(values).filter(([, v]) => v)).toString();
export async function api(path, data, method = "POST") {
  const res = await fetch("/api/" + path, {
    method: data ? method : "GET",
    headers: {
      Authorization: "Bearer " + token(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (res.status === 401 && token()) {
    sessionStorage.clear();
    location.href = "/";
    throw Error("Session expired");
  }
  if (!res.ok)
    throw Error((await res.json().catch(() => ({}))).error || res.statusText);
  if (path.startsWith("export/")) return res.blob();
  return res.json();
}
export function useData(path, rev = 0) {
  const [result, set] = useState({});
  useEffect(() => {
    let current = true;
    if (path)
      api(path)
        .then((data) => {
          if (current) set({ path, data });
        })
        .catch((e) => {
          if (current) {
            set({ path });
            notify(e.message);
          }
        });
    return () => {
      current = false;
    };
  }, [path, rev]);
  return result.path === path ? result.data : null;
}
export async function run(task) {
  try {
    await task();
  } catch (e) {
    notify(e.message);
  }
}
export const fields = (e) => Object.fromEntries(new FormData(e.currentTarget));
export const date = (s) =>
  new Date(s).toISOString().slice(0, 19).replace("T", " ");
export function upload(file, service, progress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest(),
      body = new FormData();
    body.append("file", file);
    body.append("service", service);
    x.open("POST", "/api/ingest");
    x.setRequestHeader("Authorization", "Bearer " + token());
    x.responseType = "json";
    x.upload.onprogress = (e) =>
      progress(Math.round((e.loaded / e.total) * 100));
    x.onload = () =>
      x.status === 200
        ? resolve(x.response)
        : reject(Error(x.response?.error || "Upload failed"));
    x.onerror = () => reject(Error("Connection lost"));
    x.send(body);
  });
}
