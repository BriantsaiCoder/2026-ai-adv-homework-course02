const { app, request } = require('./setup');

describe('Cart API errors', () => {
  let session = 0;
  let owner, guest;
  let productId, stock, itemId;

  beforeAll(async () => {
    const { body } = await request(app).get('/api/products').expect(200);
    const product = body.data.products.find(p => p.stock >= 2);
    productId = product.id;
    stock = product.stock;
  });

  beforeEach(async () => {
    session += 1;
    owner = { 'X-Session-Id': `cart-owner-${session}` };
    guest = { 'X-Session-Id': `cart-guest-${session}` };
    const added = await request(app).post('/api/cart').set(owner)
      .send({ productId, quantity: 2 }).expect(200);
    itemId = added.body.data.id;
  });

  async function expectError(req, status, error) {
    const { body } = await req.expect(status);
    expect(body).toMatchObject({ error, data: null });
  }

  it('rejects a request without a token or session', async () => {
    await expectError(request(app).get('/api/cart'), 401, 'UNAUTHORIZED');
  });

  it('rejects an invalid bearer token even with a valid session', async () => {
    const req = request(app).get('/api/cart').set(owner).set('Authorization', 'Bearer invalid');
    await expectError(req, 401, 'UNAUTHORIZED');
  });

  describe('Rejected cart changes', () => {
    afterEach(async () => {
      const original = await request(app).get('/api/cart').set(owner).expect(200);
      expect(original.body.data.items).toEqual([
        expect.objectContaining({ id: itemId, product_id: productId, quantity: 2 })
      ]);
      const other = await request(app).get('/api/cart').set(guest).expect(200);
      expect(other.body.data.items).toEqual([]);
    });

    it('rejects adding an item without a product ID', async () => {
      const req = request(app).post('/api/cart').set(guest).send({ quantity: 1 });
      await expectError(req, 400, 'VALIDATION_ERROR');
    });

    it.each([0, -1, 'abc'])('rejects adding quantity %j', async quantity => {
      const req = request(app).post('/api/cart').set(guest).send({ productId, quantity });
      await expectError(req, 400, 'VALIDATION_ERROR');
    });

    it('rejects a new item above stock', async () => {
      const req = request(app).post('/api/cart').set(guest).send({ productId, quantity: stock + 1 });
      await expectError(req, 400, 'STOCK_INSUFFICIENT');
    });

    it('rejects an addition that would exceed stock with the two items already in the cart', async () => {
      const req = request(app).post('/api/cart').set(owner).send({ productId, quantity: stock - 1 });
      await expectError(req, 400, 'STOCK_INSUFFICIENT');
    });

    it.each([0, -1, 'abc'])('rejects updating quantity to %j', async quantity => {
      const req = request(app).patch(`/api/cart/${itemId}`).set(owner).send({ quantity });
      await expectError(req, 400, 'VALIDATION_ERROR');
    });

    it('rejects updating quantity above stock', async () => {
      const req = request(app).patch(`/api/cart/${itemId}`).set(owner).send({ quantity: stock + 1 });
      await expectError(req, 400, 'STOCK_INSUFFICIENT');
    });

    it("hides another guest's item on update", async () => {
      const req = request(app).patch(`/api/cart/${itemId}`).set(guest).send({ quantity: 1 });
      await expectError(req, 404, 'NOT_FOUND');
    });

    it("hides another guest's item on removal", async () => {
      const req = request(app).delete(`/api/cart/${itemId}`).set(guest);
      await expectError(req, 404, 'NOT_FOUND');
    });
  });
});
