// Run with ELECTRON_RUN_AS_NODE=1: checks that koffi loads under Electron's ABI.
const koffi = require('koffi');
const user32 = koffi.load('user32.dll');
const GetForegroundWindow = user32.func('__stdcall', 'GetForegroundWindow', 'void *', []);
const hwnd = GetForegroundWindow();
console.log('koffi ok in electron', process.versions.electron, hwnd !== undefined);
