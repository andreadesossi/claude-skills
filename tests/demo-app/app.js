import * as core from "./data-core.js";
import { config } from "./data-config.js";
const adapter = await core.idbAdapter(config.appId);
const store = await core.openStore(config, adapter);
for (const t of store.list("todos")) document.querySelector("#list").append(Object.assign(document.createElement("li"), { textContent: t.title }));
navigator.serviceWorker?.register("sw.js");
window.demo = { core, config, adapter, store }; // for tests/browser_test.py
