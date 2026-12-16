// Run with ELECTRON_RUN_AS_NODE=1: checks that node:sqlite works under Electron.
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t (v TEXT)');
db.prepare('INSERT INTO t (v) VALUES (?)').run('ok');
const row = db.prepare('SELECT v FROM t').get();
if (row.v !== 'ok') throw new Error('unexpected row');
console.log('node:sqlite ok in electron', process.versions.electron);
