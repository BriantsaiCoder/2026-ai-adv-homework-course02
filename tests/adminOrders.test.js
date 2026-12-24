const { app, request, getAdminToken, registerUser } = require('./setup');
const db = require('../src/database');

describe('Admin Orders API', () => {
  let adminToken;
  let orderId;

  beforeAll(async () => {
    adminToken = await getAdminToken();

    // Create an order: register user -> add to cart -> place order
    const { token } = await registerUser();
    const prodRes = await request(app).get('/api/products');
    const productId = prodRes.body.data.products[0].id;

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, quantity: 1 });

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        recipientName: '管理員測試收件人',
        recipientEmail: 'admin-test@example.com',
        recipientAddress: '台北市管理員測試路 456 號',
      });

    orderId = orderRes.body.data.id;
  });

  it('should get admin order list', async () => {
    const res = await request(app)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body).toHaveProperty('message');
    expect(res.body.data).toHaveProperty('orders');
    expect(res.body.data).toHaveProperty('pagination');
    expect(Array.isArray(res.body.data.orders)).toBe(true);
    expect(res.body.data.orders.length).toBeGreaterThan(0);
  });

  it('should filter orders by status', async () => {
    const res = await request(app)
      .get('/api/admin/orders?status=pending')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('orders');
    for (const order of res.body.data.orders) {
      expect(order.status).toBe('pending');
    }
  });

  it('should get admin order detail', async () => {
    const res = await request(app)
      .get(`/api/admin/orders/${orderId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('id', orderId);
    expect(res.body.data).toHaveProperty('order_no');
    expect(res.body.data).toHaveProperty('items');
    expect(res.body.data).toHaveProperty('user');
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });

  it('should deny access to regular user', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).not.toBeNull();
  });
});

describe('Admin Orders API - errors, pagination and status filter', () => {
  let adminToken;
  let userToken;
  let olderOrderId;
  let newerOrderId;

  async function createOrder(productId) {
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ productId, quantity: 1 });
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        recipientName: '後台訂單測試收件人',
        recipientEmail: 'admin-orders@example.com',
        recipientAddress: '台北市後台訂單測試路 789 號',
      });
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  function listOrders(query = {}) {
    return request(app)
      .get('/api/admin/orders')
      .query(query)
      .set('Authorization', `Bearer ${adminToken}`);
  }

  beforeAll(async () => {
    adminToken = await getAdminToken();
    ({ token: userToken } = await registerUser());
    const prodRes = await request(app).get('/api/products');
    const productId = prodRes.body.data.products[0].id;

    olderOrderId = await createOrder(productId);
    newerOrderId = await createOrder(productId);
    const paidOrderId = await createOrder(productId);
    const payRes = await request(app)
      .patch(`/api/orders/${paidOrderId}/pay`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ action: 'success' });
    expect(payRes.status).toBe(200);

    // created_at 只到秒，同秒建立的訂單排序不定；固定時間讓這兩筆依序排在列表最前面
    const setCreatedAt = db.prepare('UPDATE orders SET created_at = ? WHERE id = ?');
    setCreatedAt.run('2099-01-01 00:00:00', olderOrderId);
    setCreatedAt.run('2099-01-02 00:00:00', newerOrderId);
  });

  it.each([
    ['list', () => '/api/admin/orders'],
    ['detail', () => `/api/admin/orders/${newerOrderId}`],
  ])('should return 401 for order %s without token', async (_name, path) => {
    const res = await request(app).get(path());

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('should deny order detail to regular user', async () => {
    const res = await request(app)
      .get(`/api/admin/orders/${newerOrderId}`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(403);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body.error).toBe('FORBIDDEN');
  });

  it('should return 404 for non-existent order', async () => {
    const res = await request(app)
      .get('/api/admin/orders/non-existent-order-id')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error', 'NOT_FOUND');
  });

  it('should paginate orders from newest to oldest', async () => {
    const total = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
    const page1 = await listOrders({ limit: 1 });
    const page2 = await listOrders({ limit: 1, page: 2 });

    expect(page1.status).toBe(200);
    expect(page1.body.data.orders.map((order) => order.id)).toEqual([newerOrderId]);
    expect(page1.body.data.pagination).toEqual({ total, page: 1, limit: 1, totalPages: total });
    expect(page2.status).toBe(200);
    expect(page2.body.data.orders.map((order) => order.id)).toEqual([olderOrderId]);
    expect(page2.body.data.pagination).toEqual({ total, page: 2, limit: 1, totalPages: total });
  });

  it('should round totalPages up when the last page is not full', async () => {
    const total = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
    const res = await listOrders({ limit: total - 1 });

    expect(res.status).toBe(200);
    expect(res.body.data.orders).toHaveLength(total - 1);
    expect(res.body.data.pagination.totalPages).toBe(2);
  });

  it.each([
    ['limit', '101', 100],
    ['limit', '-5', 1],
    ['page', '0', 1],
    ['page', '-1', 1],
    ['page', 'abc', 1],
  ])('should clamp %s=%s to %i', async (param, value, expected) => {
    const res = await listOrders({ [param]: value });

    expect(res.status).toBe(200);
    expect(res.body.data.pagination[param]).toBe(expected);
    expect(res.body.data.orders[0].id).toBe(newerOrderId);
  });

  it('should ignore an unknown status', async () => {
    const all = await listOrders();
    const res = await listOrders({ status: 'shipped' });

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.total).toBe(all.body.data.pagination.total);
    expect(res.body.data.orders.length).toBe(all.body.data.orders.length);
  });

  it('should return only pending orders for status=pending', async () => {
    const all = await listOrders();
    const res = await listOrders({ status: 'pending' });

    expect(res.status).toBe(200);
    expect(res.body.data.orders.length).toBeGreaterThan(0);
    expect(res.body.data.orders.every((order) => order.status === 'pending')).toBe(true);
    // beforeAll 建了一筆 paid 訂單，篩選後總數必須變少
    expect(res.body.data.pagination.total).toBeLessThan(all.body.data.pagination.total);
  });
});
