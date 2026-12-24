const { app, request } = require('./setup');

describe('Page routes', () => {
  it.each([
    ['/', '首頁', 'auth-nav'],
    ['/products/42', '商品詳情', 'auth-nav'],
    ['/cart', '購物車', 'auth-nav'],
    ['/checkout', '結帳', 'auth-nav'],
    ['/login', '登入', 'auth-nav'],
    ['/orders', '我的訂單', 'auth-nav'],
    ['/orders/73', '訂單詳情', 'auth-nav'],
    ['/admin/products', '商品管理', 'admin-auth-nav'],
    ['/admin/orders', '訂單管理', 'admin-auth-nav'],
  ])('GET %s renders the expected title and layout', async (path, title, navId) => {
    const res = await request(app).get(path).expect(200).expect('Content-Type', /text\/html/);

    expect(res.text).toContain(`<title>${title} - 花漾生活</title>`);
    expect(res.text).toContain(`id="${navId}"`);
  });

  it('escapes the product ID in the product detail page', async () => {
    const id = '<product>"&';
    const res = await request(app).get(`/products/${encodeURIComponent(id)}`).expect(200);

    expect(res.text).toContain('data-product-id="&lt;product&gt;&#34;&amp;"');
    expect(res.text).not.toContain('<product>');
  });

  it('escapes the order ID and payment result in their respective attributes', async () => {
    const id = '<order>"&';
    const res = await request(app)
      .get(`/orders/${encodeURIComponent(id)}`)
      .query({ payment: '<paid>"&' })
      .expect(200);

    expect(res.text).toContain('data-order-id="&lt;order&gt;&#34;&amp;"');
    expect(res.text).toContain('data-payment-result="&lt;paid&gt;&#34;&amp;"');
    expect(res.text).not.toContain('<order>');
    expect(res.text).not.toContain('<paid>');
  });

  it('renders the HTML 404 page for unknown pages', async () => {
    const res = await request(app).get('/missing-page').expect(404).expect('Content-Type', /text\/html/);

    expect(res.text).toContain('<title>找不到頁面 - 花漾生活</title>');
  });

  it('returns a JSON 404 for unknown API paths', async () => {
    const res = await request(app).get('/api/missing').expect(404).expect('Content-Type', /application\/json/);

    expect(res.body).toMatchObject({ error: 'NOT_FOUND', data: null });
  });
});
