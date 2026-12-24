const { app, request, getAdminToken, registerUser } = require('./setup');

describe('Orders API errors', () => {
  const orderBody = {
    recipientName: '測試收件人',
    recipientEmail: 'recipient@example.com',
    recipientAddress: '台北市測試路 123 號'
  };
  let buyer, other;
  let productId, orderId;

  beforeAll(async () => {
    const admin = { Authorization: `Bearer ${await getAdminToken()}` };
    buyer = { Authorization: `Bearer ${(await registerUser()).token}` };
    other = { Authorization: `Bearer ${(await registerUser()).token}` };

    const product = await request(app).post('/api/admin/products').set(admin)
      .send({ name: '訂單錯誤測試商品', price: 100, stock: 3 }).expect(201);
    productId = product.body.data.id;

    // Fill the other user's cart first: the cart API rejects 3 once the buyer's order leaves 2 in stock
    await request(app).post('/api/cart').set(other).send({ productId, quantity: 3 }).expect(200);
    await request(app).post('/api/cart').set(buyer).send({ productId, quantity: 1 }).expect(200);
    const order = await request(app).post('/api/orders').set(buyer).send(orderBody).expect(201);
    orderId = order.body.data.id;
  });

  async function expectError(req, status, error) {
    const { body } = await req.expect(status);
    expect(body).toMatchObject({ error, data: null });
  }

  describe('Rejected order creation', () => {
    afterEach(async () => {
      const cart = await request(app).get('/api/cart').set(other).expect(200);
      expect(cart.body.data.items).toEqual([
        expect.objectContaining({ product_id: productId, quantity: 3 })
      ]);
      const orders = await request(app).get('/api/orders').set(other).expect(200);
      expect(orders.body.data.orders).toEqual([]);
      const product = await request(app).get(`/api/products/${productId}`).expect(200);
      expect(product.body.data.stock).toBe(2);
    });

    it.each(['recipientName', 'recipientEmail', 'recipientAddress'])('rejects an order without %s', async field => {
      const req = request(app).post('/api/orders').set(other).send({ ...orderBody, [field]: undefined });
      await expectError(req, 400, 'VALIDATION_ERROR');
    });

    it.each(['abc', 'a@b'])('rejects the malformed email %s', async recipientEmail => {
      const req = request(app).post('/api/orders').set(other).send({ ...orderBody, recipientEmail });
      await expectError(req, 400, 'VALIDATION_ERROR');
    });

    it('rejects an order above stock', async () => {
      const req = request(app).post('/api/orders').set(other).send(orderBody);
      await expectError(req, 400, 'STOCK_INSUFFICIENT');
    });
  });

  it("hides another user's order", async () => {
    await expectError(request(app).get(`/api/orders/${orderId}`).set(other), 404, 'NOT_FOUND');
  });

  it("lists only the user's own orders", async () => {
    const own = await request(app).get('/api/orders').set(buyer).expect(200);
    expect(own.body.data.orders).toEqual([expect.objectContaining({ id: orderId })]);
    const none = await request(app).get('/api/orders').set(other).expect(200);
    expect(none.body.data.orders).toEqual([]);
  });
});
