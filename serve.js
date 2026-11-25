/*
 * 本地静态服务器（零依赖，仅用于开发）
 * 用法：node serve.js  然后浏览器打开 http://127.0.0.1:8123
 * 说明：关卡/数值走 src/data/*.json，浏览器直接双击 index.html 会被 CORS 拦截，因此需要 http 访问。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = 8123;
const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.mp3': 'audio/mpeg'
};

http.createServer((req, res) => {
    let urlPath = decodeURIComponent(req.url.split('?')[0]);
    if (urlPath === '/') urlPath = '/index.html';

    const filePath = path.join(root, urlPath);
    if (!filePath.startsWith(root)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
    }

    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404);
            res.end('not found');
            return;
        }
        res.writeHead(200, {
            'Content-Type': types[path.extname(filePath)] || 'application/octet-stream'
        });
        res.end(data);
    });
}).listen(port, '127.0.0.1', () => {
    console.log('Bapi War dev server: http://127.0.0.1:' + port);
});
