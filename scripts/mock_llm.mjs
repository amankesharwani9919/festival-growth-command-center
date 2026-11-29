// Scripted stand-in for the Anthropic Messages API, used ONLY for automated UI tests of the chat plumbing
// (tool loop, proposal cards, confirmation). It is not used by the product. Usage: node scripts/mock_llm.mjs 8898
import http from 'node:http';
http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    const body = JSON.parse(b); const last = body.messages.at(-1);
    const userText = JSON.stringify(body.messages.filter((m) => m.role === 'user' && typeof m.content === 'string').at(-1)?.content || '');
    const results = Array.isArray(last.content) ? last.content.filter((x) => x.type === 'tool_result') : [];
    let reply;
    if (!results.length) reply = /task/i.test(userText)
      ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'propose_task', input: { title: 'Cap Paid Social; move ₹20k to College Partnerships', owner: 'Arjun Verma', due_date: '2026-12-03', priority: 'High', link_type: 'campaign', link_id: 'C02' } }] }
      : { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'get_campaign_detail', input: { campaign: 'Paid Social' } }] };
    else {
      const r = JSON.parse(results[0].content);
      const text = r.campaign ? `**Answer** — ${r.campaign.name} costs ₹${r.campaign.cost_per_attendee} per attendee vs ₹${r.blended.cost_per_registered_attendee} blended; show rate ${r.campaign.show_rate}.` : `**Answer** — Task prepared and awaiting your confirmation.`;
      reply = { stop_reason: 'end_turn', content: [{ type: 'text', text }] };
    }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply));
  });
}).listen(Number(process.argv[2] || 8898));
