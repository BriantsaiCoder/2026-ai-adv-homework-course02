const { app, request, getAdminToken, registerUser } = require('./setup');

describe('Admin Products API', () => {
  let adminToken;
  let createdProductId;

  beforeAll(async () => {
    adminToken = await getAdminToken();
  });

  it('should get admin product list', async () => {
    const res = await request(app)
      .get('/api/admin/products')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body).toHaveProperty('message');
    expect(res.body.data).toHaveProperty('products');
    expect(res.body.data).toHaveProperty('pagination');
    expect(Array.isArray(res.body.data.products)).toBe(true);
  });

  it('should create a new product', async () => {
    const res = await request(app)
      .post('/api/admin/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: '測試花卉商品',
        description: '這是一個測試商品',
        price: 500,
        stock: 100,
        image_url: 'https://images.unsplash.com/photo-test',
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data).toHaveProperty('name', '測試花卉商品');
    expect(res.body.data).toHaveProperty('price', 500);
    expect(res.body.data).toHaveProperty('stock', 100);

    createdProductId = res.body.data.id;
  });

  it('should update a product', async () => {
    const res = await request(app)
      .put(`/api/admin/products/${createdProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: '更新後的花卉商品', price: 600 });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('name', '更新後的花卉商品');
    expect(res.body.data).toHaveProperty('price', 600);
  });

  it('should delete a product', async () => {
    const res = await request(app)
      .delete(`/api/admin/products/${createdProductId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('error', null);

    // Verify product is gone
    const getRes = await request(app).get(`/api/products/${createdProductId}`);
    expect(getRes.status).toBe(404);
  });

  it('should deny access to regular user', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .get('/api/admin/products')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).not.toBeNull();
  });

  it('should deny access without token', async () => {
    const res = await request(app).get('/api/admin/products');

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).not.toBeNull();
  });
});

describe('Admin Products API - error responses', () => {
  const validProduct = { name: '錯誤分支測試商品', price: 300, stock: 5 };
  const invalidNames = [
    ['empty name', { name: '' }],
    ['blank name', { name: '   ' }],
    ['null name', { name: null }],
    ['numeric name', { name: 123 }],
  ];
  const invalidPrices = [
    ['zero price', { price: 0 }],
    ['negative price', { price: -1 }],
    ['decimal price', { price: 1.5 }],
    ['string price', { price: '100' }],
  ];
  const invalidStocks = [
    ['negative stock', { stock: -1 }],
    ['decimal stock', { stock: 1.5 }],
    ['string stock', { stock: '10' }],
  ];
  let adminToken;
  let productId;

  const asAdmin = (method, path) =>
    request(app)[method](`/api/admin/products${path}`).set('Authorization', `Bearer ${adminToken}`);

  async function getProduct() {
    const res = await request(app).get(`/api/products/${productId}`);
    expect(res.status).toBe(200);
    return res.body.data;
  }

  async function countProducts() {
    const res = await asAdmin('get', '');
    expect(res.status).toBe(200);
    return res.body.data.pagination.total;
  }

  function expectError(res, status, error) {
    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ data: null, error });
  }

  beforeAll(async () => {
    adminToken = await getAdminToken();
    const res = await asAdmin('post', '').send(validProduct);
    expect(res.status).toBe(201);
    productId = res.body.data.id;
  });

  // undefined 欄位不會出現在 JSON 中，等同缺少該欄位
  it.each([
    ['missing name', { name: undefined }],
    ...invalidNames,
    ['missing price', { price: undefined }],
    ...invalidPrices,
    ['missing stock', { stock: undefined }],
    ...invalidStocks,
  ])('should reject creating a product with %s', async (_label, invalidField) => {
    const before = await countProducts();

    const res = await asAdmin('post', '').send({ ...validProduct, ...invalidField });

    expectError(res, 400, 'VALIDATION_ERROR');
    expect(await countProducts()).toBe(before);
  });

  // 同時送出合法的 description，確認驗證失敗時整筆都不寫入
  it.each([
    ...invalidNames,
    ...invalidPrices,
    ...invalidStocks,
  ])('should reject updating a product with %s', async (_label, invalidField) => {
    const before = await getProduct();

    const res = await asAdmin('put', `/${productId}`).send({ description: '不應寫入', ...invalidField });

    expectError(res, 400, 'VALIDATION_ERROR');
    expect(await getProduct()).toEqual(before);
  });

  it('should return 404 when updating a non-existent product', async () => {
    const res = await asAdmin('put', '/non-existent-id').send({ price: 100 });

    expectError(res, 404, 'NOT_FOUND');
  });

  it('should return 404 when deleting a non-existent product', async () => {
    const res = await asAdmin('delete', '/non-existent-id');

    expectError(res, 404, 'NOT_FOUND');
  });

  it('should not delete a product in a pending order', async () => {
    const { token } = await registerUser();
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, quantity: 1 });
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
      });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.data.status).toBe('pending');

    const res = await asAdmin('delete', `/${productId}`);

    expectError(res, 409, 'CONFLICT');
    expect((await getProduct()).id).toBe(productId);
  });

  it('should not delete a product in a cart until it is removed from the cart', async () => {
    const sessionId = 'admin-delete-cart-session';
    const createRes = await asAdmin('post', '').send(validProduct);
    expect(createRes.status).toBe(201);
    const cartProductId = createRes.body.data.id;
    const cartRes = await request(app)
      .post('/api/cart')
      .set('X-Session-Id', sessionId)
      .send({ productId: cartProductId, quantity: 1 });
    expect(cartRes.status).toBe(200);

    const blockedRes = await asAdmin('delete', `/${cartProductId}`);

    expectError(blockedRes, 409, 'CONFLICT');
    expect(blockedRes.body.message).toContain('購物車');
    const cart = await request(app).get('/api/cart').set('X-Session-Id', sessionId);
    expect(cart.body.data.items.map((item) => item.product_id)).toEqual([cartProductId]);

    const removeRes = await request(app)
      .delete(`/api/cart/${cart.body.data.items[0].id}`)
      .set('X-Session-Id', sessionId);
    expect(removeRes.status).toBe(200);
    expect((await asAdmin('delete', `/${cartProductId}`)).status).toBe(200);
  });
});
