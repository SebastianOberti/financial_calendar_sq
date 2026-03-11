const https = require('https');
const url = require('url');

const TEAM_CONFIG = {
  accounting: { label: 'Accounting', icon: '📋' },
  treasury:   { label: 'Treasury',   icon: '💼' },
  strategic:  { label: 'Strategic',  icon: '📊' },
  corporate:  { label: 'Corporate',  icon: '🏢' },
};

function daysBetween(dateStr) {
  const due = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return Math.floor((today - due) / (1000 * 60 * 60 * 24));
}

async function fetchOverdueTasks(supabaseUrl, supabaseKey) {
  const today = new Date().toISOString().split('T')[0];
  const endpoint = `${supabaseUrl}/rest/v1/tasks?done=eq.false&due_date=lt.${today}&select=id,title,team,due_date&order=due_date.asc`;

  return new Promise((resolve, reject) => {
    const parsed = url.parse(endpoint);
    const options = {
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'GET',
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('Failed to parse Supabase response: ' + data)); }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

async function sendSlackMessage(webhookUrl, text) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ text });
    const parsed = url.parse(webhookUrl);
    const options = {
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(res.statusCode));
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

exports.handler = async () => {
  const SUPABASE_URL     = process.env.SUPABASE_URL;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
  const SLACK_WEBHOOK_URL = process.env.SLACK_WEBHOOK_URL;

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SLACK_WEBHOOK_URL) {
    console.error('Missing env vars: SUPABASE_URL, SUPABASE_ANON_KEY, SLACK_WEBHOOK_URL');
    return { statusCode: 500, body: 'Missing environment variables' };
  }

  let tasks;
  try {
    tasks = await fetchOverdueTasks(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (err) {
    console.error('Supabase error:', err.message);
    return { statusCode: 500, body: err.message };
  }

  if (!tasks || tasks.length === 0) {
    console.log('No overdue tasks today.');
    return { statusCode: 200, body: 'No overdue tasks' };
  }

  // Group by team
  const grouped = {};
  for (const task of tasks) {
    if (!grouped[task.team]) grouped[task.team] = [];
    grouped[task.team].push(task);
  }

  // Build Slack message
  const teamOrder = ['accounting', 'treasury', 'strategic', 'corporate'];
  let lines = ['🔴 *Tareas vencidas — Financial Calendar*\n'];

  for (const team of teamOrder) {
    if (!grouped[team]) continue;
    const cfg = TEAM_CONFIG[team] || { label: team, icon: '•' };
    const count = grouped[team].length;
    lines.push(`${cfg.icon} *${cfg.label} (${count})*`);
    for (const t of grouped[team]) {
      const days = daysBetween(t.due_date);
      const daysStr = days === 1 ? 'hace 1 día' : `hace ${days} días`;
      lines.push(`• ${t.title} — vencida ${daysStr}`);
    }
    lines.push('');
  }

  const message = lines.join('\n').trim();

  try {
    await sendSlackMessage(SLACK_WEBHOOK_URL, message);
    console.log(`Sent Slack alert for ${tasks.length} overdue task(s).`);
    return { statusCode: 200, body: `Sent alert for ${tasks.length} task(s)` };
  } catch (err) {
    console.error('Slack error:', err.message);
    return { statusCode: 500, body: err.message };
  }
};
