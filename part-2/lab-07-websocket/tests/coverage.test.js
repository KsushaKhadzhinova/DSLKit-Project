// Paths a real client cannot reach on demand, driven through a fake Socket.IO server.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { attachSocket } = require('../src/socket');
const { verifyToken } = require('../src/token');

const fakeIo = () => {
  const io = { sockets: { sockets: new Map() } };
  io.use = (fn) => (io.handshake = fn);
  io.on = (_event, fn) => (io.connection = fn);
  io.to = () => ({ emit() {} });
  return io;
};
const fakeSocket = (handshake) => {
  const handlers = {};
  return {
    id: 's1',
    handshake,
    data: { username: 'alice' },
    connected: true,
    handlers,
    use() {},
    emit() {},
    join() {},
    leave() {},
    broadcast: { emit() {} },
    to: () => ({ emit() {} }),
    on: (event, fn) => (handlers[event] = fn),
  };
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a handshake without auth data is rejected, a forwarded address is read behind a proxy', () => {
  const io = fakeIo();
  attachSocket(io, { trustProxy: true });
  let refused;
  io.handshake(fakeSocket({ address: '10.0.0.1', headers: {} }), (error) => (refused = error));
  assert.match(refused.message, /username/);
  let accepted = 'not called';
  io.handshake(fakeSocket({ address: '10.0.0.1', auth: { username: 'bob' }, headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' } }), (error) => (accepted = error));
  assert.equal(accepted, undefined);
});

test('a join that finishes after the client left is refused, a throwing answer callback is only logged', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const io = fakeIo();
  let release;
  attachSocket(io, { history: { list: () => new Promise((resolve) => (release = resolve)) } });
  const socket = fakeSocket({ address: '10.0.0.1', auth: {} });
  io.connection(socket);
  let answer;
  socket.handlers['room:join']({ room: 'r1' }, (reply) => (answer = reply));
  await settle();
  socket.connected = false;
  release([]);
  await settle();
  assert.equal(answer.ok, false);
  socket.handlers['room:leave']({ room: 'r1' }, () => {
    throw new Error('broken callback');
  });
  await settle();
  assert.equal(logged.mock.calls.at(-1).arguments[1], 'broken callback');
  socket.handlers.disconnect();
});

test('a correctly signed body that is not JSON gives no user', () => {
  const body = Buffer.from('not json').toString('base64url');
  const signature = crypto.createHmac('sha256', 'secret').update(body).digest('base64url');
  assert.equal(verifyToken(`${body}.${signature}`, 'secret'), null);
});
