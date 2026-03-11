const https = require('https');
const url = require('url');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const SLACK_WEBHOOK_URL = process.env.SLACK_WEBHOOK_URL;
  if (!SLACK_WEBHOOK_URL) {
    return { statusCode: 500, body: 'SLACK_WEBHOOK_URL not configured' };
  }

  return new Promise((resolve) => {
    const parsed = url.parse(SLACK_WEBHOOK_URL);
    const options = {
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(event.body),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: data,
        });
      });
    });

    req.on('error', (err) => {
      resolve({ statusCode: 500, body: err.message });
    });

    req.write(event.body);
    req.end();
  });
};
