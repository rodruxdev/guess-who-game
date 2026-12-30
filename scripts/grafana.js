/**
 * `npm run grafana`: sends the dashboard and the alerts of the folder `monitoring` to Grafana Cloud. The files
 * win: running it again replaces what is there, without making copies.
 *
 * The local Grafana doesn't need it, because it reads the same files.
 */
import { readFile } from "node:fs/promises";

/** The folder in Grafana. */
const FOLDER = "whox-that";

const { GRAFANA_URL = "", GRAFANA_TOKEN } = process.env;
// The token is a secret, so it only goes to an address with encryption.
if (!URL.canParse(GRAFANA_URL) || new URL(GRAFANA_URL).protocol !== "https:" || !GRAFANA_TOKEN) {
  console.error("GRAFANA_URL, which starts with https:, or GRAFANA_TOKEN is missing. README.md says where they come from.");
  process.exit(1);
}

/** What has the numbers is "prometheus" in the local Grafana, and has another id in Grafana Cloud. */
async function read(name) {
  const text = await readFile(new URL(`../monitoring/${name}`, import.meta.url), "utf8");
  return JSON.parse(text.replace(/(uid": )"prometheus"/gi, '$1"grafanacloud-prom"'));
}

/** Fails with what Grafana says, but for the statuses in `expected`. */
async function call(method, path, body, expected = []) {
  const response = await fetch(new URL(path, GRAFANA_URL), {
    method,
    headers: {
      authorization: `Bearer ${GRAFANA_TOKEN}`,
      "content-type": "application/json",
      // So the alerts can also be changed in the browser, for example to try something.
      "x-disable-provenance": "true",
    },
    body: body && JSON.stringify(body),
  });
  if (response.ok || expected.includes(response.status)) return response.status;
  throw new Error(`Grafana answered ${response.status} to ${method} ${path}: ${await response.text()}`);
}

// These addresses are the old ones of Grafana. Version 13 still has them. The new ones for the alerts aren't
// finished, and all of them need the number of the account.
try {
  const [dashboard, { groups }] = await Promise.all([read("dashboard.json"), read("alerts.json")]);
  if ((await call("GET", `/api/folders/${FOLDER}`, undefined, [404])) === 404) {
    await call("POST", "/api/folders", { uid: FOLDER, title: FOLDER });
  }
  await call("POST", "/api/dashboards/db", { dashboard, folderUid: FOLDER, overwrite: true });
  console.log(`The dashboard is at ${new URL(`/d/${dashboard.uid}`, GRAFANA_URL)}`);
  for (const { name, interval, rules } of groups) {
    await call("PUT", `/api/v1/provisioning/folder/${FOLDER}/rule-groups/${name}`, {
      title: name,
      folderUid: FOLDER,
      // In seconds, from a text such as "60s".
      interval: Number.parseInt(interval),
      rules: rules.map((rule) => ({ ...rule, orgID: 1, folderUID: FOLDER, ruleGroup: name })),
    });
    console.log(`The alerts are there too: ${rules.map(({ title }) => title).join(", ")}`);
  }
} catch (error) {
  console.error(error.cause ? `${error.message}: ${error.cause.message}` : error.message);
  process.exit(1);
}
