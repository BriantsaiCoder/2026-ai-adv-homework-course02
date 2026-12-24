const http = require('http');
const { once } = require('events');
const request = require('supertest');
const app = require('../app');

// 直接把 app 交給 supertest 時，每次請求都會在萬用位址另開臨時埠，再連到 127.0.0.1。
// 本機其他程式若已占用 127.0.0.1 的同一個埠，請求會送到那個程式。所以先明確綁定 127.0.0.1。
const server = http.createServer(app);

beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});

afterAll(async () => {
  server.close();
  await once(server, 'close');
});

/**
 * Login with the seed admin account and return the JWT token.
 */
async function getAdminToken() {
  const res = await request(server)
    .post('/api/auth/login')
    .send({ email: 'admin@hexschool.com', password: '12345678' });
  return res.body.data.token;
}

/**
 * Register a new user and return { token, user }.
 */
async function registerUser(overrides = {}) {
  const email = overrides.email || `test-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const res = await request(server)
    .post('/api/auth/register')
    .send({
      email,
      password: overrides.password || 'password123',
      name: overrides.name || '測試使用者',
    });
  return { token: res.body.data.token, user: res.body.data.user };
}

module.exports = { app: server, request, getAdminToken, registerUser };
