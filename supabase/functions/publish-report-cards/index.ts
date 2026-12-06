// Supabase Edge Function: Publication sécurisée des bulletins scolaires
// Déploiement: supabase functions deploy publish-report-cards

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );

  const { reportCardIds, visibleToParents = true } = await req.json();
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401 });
  }

  const rows = (reportCardIds as string[]).map((id) => ({
    report_card_id: id,
    published_by: userData.user.id,
    is_visible_to_parents: visibleToParents,
  }));

  const { data, error } = await supabase
    .from('report_card_publications')
    .upsert(rows, { onConflict: 'report_card_id' })
    .select();

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 400 });
  }

  await supabase.from('audit_logs').insert({
    actor_id: userData.user.id,
    action: 'PUBLISH_REPORT_CARDS',
    entity_type: 'report_cards',
    details: { count: rows.length, visibleToParents },
  });

  return new Response(JSON.stringify({ published: data }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
