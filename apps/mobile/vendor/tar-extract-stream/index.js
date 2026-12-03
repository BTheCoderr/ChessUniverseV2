"use strict";

const { Writable } = require("node:stream");
const real = require("node-tar");

// Expo SDK 54 pipes an npm tarball into tar.extract(options). tar 7 returned
// a writable stream. tar 8.1.1 (the patched release) requires options.input
// or options.file and returns a promise. When those are absent, collect the
// piped bytes and extract them with the patched implementation.
function extract(options, files) {
  const opt = options ?? {};
  if (opt.input != null || opt.file) {
    return real.extract(opt, files);
  }

  const chunks = [];
  return new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk);
      callback();
    },
    final(callback) {
      real
        .extract({ ...opt, input: Buffer.concat(chunks) }, files)
        .then(() => callback(), callback);
    },
  });
}

module.exports = {
  ...real,
  extract,
  x: extract,
};
