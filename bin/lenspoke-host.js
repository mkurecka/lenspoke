#!/usr/bin/env node
// Chrome native messaging host: 4-byte little-endian length, then JSON. Nothing else may go to stdout.
import { planForm } from "../fill.js";
import { askForm, connect } from "../model.js";
import { PROFILE_FORM, loadProfile, saveProfile } from "../profile.js";

const send = (message) => {
  const body = Buffer.from(JSON.stringify(message));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([head, body]));
};

const handlers = {
  profile: () => ({ form: PROFILE_FORM, profile: loadProfile() }),
  save: ({ profile }) => ({ profile: saveProfile(profile) }),
  async plan({ page, task }) {
    const profile = loadProfile();
    if (!Object.keys(profile).length && !task) throw Error("Nejdřív vyplň Moje údaje.");
    const server = await connect();
    return planForm(askForm(server), page, String(task || "").slice(0, 2000), profile);
  },
};

let buffer = Buffer.alloc(0);
let queue = Promise.resolve();
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE(0)) {
    const size = buffer.readUInt32LE(0);
    const message = JSON.parse(buffer.subarray(4, 4 + size));
    buffer = buffer.subarray(4 + size);
    queue = queue.then(async () => {
      try {
        if (!Object.hasOwn(handlers, message.type)) throw Error("Neznámý požadavek.");
        send({ id: message.id, result: await handlers[message.type](message) });
      } catch (e) {
        send({ id: message.id, error: e.message });
      }
    });
  }
});
process.stdin.on("end", () => process.exit(0));
