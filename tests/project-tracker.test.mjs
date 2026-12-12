// Run with node --experimental-strip-types --test tests/project-tracker.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  finalStage,
  percent,
  projectKey,
  readProjects,
  removeProject,
  saveProject,
  statusText,
} from "../src/lib/project-tracker.ts";

const draft = {
  name: "  Interview reel  ",
  deadline: "2027-03-05",
  stage: 0,
  notes: "Private note",
};

function storage(t) {
  const values = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  return values;
}

test("saved projects retain a stage history and exclude private notes from updates", (t) => {
  storage(t);
  const [first] = saveProject(draft);
  const [second] = saveProject({ ...draft, name: "New reel" });
  const [edited] = saveProject({ ...draft, stage: 2 }, first);
  assert.equal(edited.name, "Interview reel");
  assert.equal(percent(edited.stage), 50);
  assert.match(statusText(edited), /Review · 50%/);
  assert.doesNotMatch(statusText(edited), /Private note/);
  const [delivered] = saveProject({ ...draft, stage: finalStage }, edited);
  assert.equal(percent(delivered.stage), 100);
  assert.deepEqual(
    readProjects()[0].history.map((entry) => entry.stage),
    [0, 2, finalStage],
  );
  assert.deepEqual(removeProject(delivered.id), [second]);
  assert.throws(() => saveProject(draft, delivered), /changed/);
});

test("invalid entries cannot overwrite projects", (t) => {
  const values = storage(t);
  assert.throws(() => saveProject({ ...draft, name: " " }));
  assert.throws(() => saveProject({ ...draft, stage: 20 }));
  assert.throws(() => saveProject({ ...draft, deadline: "2027-02-30" }));
  values.set(projectKey, "bad data");
  assert.throws(() => saveProject(draft));
  assert.equal(values.get(projectKey), "bad data");
});
