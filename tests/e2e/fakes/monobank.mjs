// Підставний monobank для e2e: рахунок → сторінка «Оплатити» → підписаний вебхук → повернення на сайт.
// Гроші й справжній банк участі не беруть. Адреса — MONOBANK_ACQUIRING_URL.
import { createSign, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = Number(process.env.E2E_BANK_PORT ?? 8136);
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const invoices = new Map();

const json = (res, data, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
};

const card = (id, i) => ({
    invoiceId: id,
    status: i.status,
    amount: i.amount,
    finalAmount: i.status === 'success' ? i.amount : 0,
    ccy: 980,
    reference: i.merchantPaymInfo?.reference,
    createdDate: i.createdDate,
    modifiedDate: i.modifiedDate,
    paymentInfo: { maskedPan: '444403******1902', paymentSystem: 'visa' },
});

async function pay(id, status) {
    const invoice = invoices.get(id);
    invoice.status = status;
    invoice.modifiedDate = new Date().toISOString();
    const body = JSON.stringify(card(id, invoice));
    const sign = createSign('SHA256').update(body).sign(privateKey, 'base64');
    const res = await fetch(invoice.webHookUrl, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sign': sign }, body });
    if (!res.ok) throw new Error(`webhook ${res.status}`);
}

createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
        let raw = '';
        for await (const chunk of req) raw += chunk;
        if (url.pathname === '/api/merchant/pubkey') {
            return json(res, { key: Buffer.from(publicKey.export({ type: 'spki', format: 'pem' })).toString('base64') });
        }
        if (url.pathname === '/api/merchant/invoice/create') {
            const id = `e2e${invoices.size + 1}${Date.now().toString(36)}`;
            const now = new Date().toISOString();
            invoices.set(id, { ...JSON.parse(raw), status: 'created', createdDate: now, modifiedDate: now });
            return json(res, { invoiceId: id, pageUrl: `http://127.0.0.1:${PORT}/pay/${id}` });
        }
        if (url.pathname === '/api/merchant/invoice/status') {
            const id = url.searchParams.get('invoiceId');
            return invoices.has(id) ? json(res, card(id, invoices.get(id))) : json(res, { errCode: 'NOT_FOUND' }, 404);
        }
        if (url.pathname === '/api/merchant/wallet') return json(res, { wallet: [] });
        const page = url.pathname.match(/^\/pay\/(\w+)(\/ok|\/fail)?$/);
        if (page && invoices.has(page[1])) {
            const invoice = invoices.get(page[1]);
            if (page[2]) {
                await pay(page[1], page[2] === '/ok' ? 'success' : 'failure');
                res.writeHead(302, { location: invoice.redirectUrl });
                return res.end();
            }
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            return res.end(`<h1>Тестовий банк: ${invoice.amount / 100} грн</h1><a href="/pay/${page[1]}/ok">Оплатити</a> <a href="/pay/${page[1]}/fail">Відмова</a>`);
        }
        return json(res, { errCode: 'NOT_FOUND' }, 404);
    } catch (e) {
        return json(res, { errCode: 'FAKE', errText: String(e) }, 500);
    }
}).listen(PORT, '127.0.0.1');
