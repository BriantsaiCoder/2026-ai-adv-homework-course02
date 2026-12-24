const { app, request } = require('./setup');

function withoutComments(html) {
  return html.replace(/<!--.*?-->/gs, '');
}

describe('Page routes', () => {
  it.each([
    ['/', '首頁', 'auth-nav', '挑選花禮', 'index'],
    ['/products/42', '商品詳情', 'auth-nav', 'data-product-id="42"', 'product-detail'],
    ['/cart', '購物車', 'auth-nav', '>購物車</h1>', 'cart'],
    ['/checkout', '結帳', 'auth-nav', '>結帳</h1>', 'checkout'],
    ['/login', '登入', 'auth-nav', 'id="login-email"', 'login'],
    ['/orders', '我的訂單', 'auth-nav', '>我的訂單</h1>', 'orders'],
    ['/orders/73', '訂單詳情', 'auth-nav', 'data-order-id="73"', 'order-detail'],
    ['/admin/products', '商品管理', 'admin-auth-nav', '>商品管理</h1>', 'admin-products'],
    ['/admin/orders', '訂單管理', 'admin-auth-nav', '>訂單管理</h1>', 'admin-orders'],
  ])('GET %s renders the expected title, layout, content and script', async (path, title, navId, content, script) => {
    const res = await request(app).get(path).expect(200).expect('Content-Type', /text\/html/);
    const html = withoutComments(res.text);

    expect(html).toContain(`<title>${title} - 花漾生活</title>`);
    expect(html).toContain(`id="${navId}"`);
    expect(html).toContain(content);
    expect(html).toContain(`<script src="/js/pages/${script}.js"></script>`);
  });

  it('escapes the product ID in the product detail page', async () => {
    const id = '<product>"&';
    const res = await request(app).get(`/products/${encodeURIComponent(id)}`).expect(200);
    const html = withoutComments(res.text);

    expect(html).toContain('data-product-id="&lt;product&gt;&#34;&amp;"');
    expect(res.text).not.toContain('<product>');
  });

  it('escapes the order ID and payment result in their respective attributes', async () => {
    const id = '<order>"&';
    const res = await request(app)
      .get(`/orders/${encodeURIComponent(id)}`)
      .query({ payment: '<paid>"&' })
      .expect(200);
    const html = withoutComments(res.text);

    expect(html).toContain('data-order-id="&lt;order&gt;&#34;&amp;"');
    expect(html).toContain('data-payment-result="&lt;paid&gt;&#34;&amp;"');
    expect(res.text).not.toContain('<order>');
    expect(res.text).not.toContain('<paid>');
  });

  it('renders the HTML 404 page for unknown pages', async () => {
    const res = await request(app).get('/missing-page').expect(404).expect('Content-Type', /text\/html/);
    const html = withoutComments(res.text);

    expect(html).toContain('<title>找不到頁面 - 花漾生活</title>');
    expect(html).toContain('這一頁找不到了');
  });

  it('returns a JSON 404 for unknown API paths', async () => {
    const res = await request(app).get('/api/missing').expect(404).expect('Content-Type', /application\/json/);

    expect(res.body).toMatchObject({ error: 'NOT_FOUND', data: null });
  });
});
