// Supabase Edge Function: Encaissement transactionnel anti-doublon
// Déploiement: supabase functions deploy record-payment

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

  const body = await req.json();
  const { idempotencyKey, studentId, academicYearId, studentFeeId, amount, paymentMethod, externalReference } = body;

  const { data: existing } = await supabase
    .from('payments')
    .select('id')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existing) {
    return new Response(JSON.stringify({ error: 'Duplicate payment prevented', paymentId: existing.id }), { status: 409 });
  }

  const { data: payment, error: payErr } = await supabase
    .from('payments')
    .insert({
      academic_year_id: academicYearId,
      student_id: studentId,
      amount,
      payment_method: paymentMethod,
      external_reference: externalReference,
      idempotency_key: idempotencyKey,
      status: 'confirmed',
    })
    .select()
    .single();

  if (payErr) {
    return new Response(JSON.stringify({ error: payErr.message }), { status: 400 });
  }

  await supabase.from('payment_allocations').insert({
    payment_id: payment.id,
    student_fee_id: studentFeeId,
    allocated_amount: amount,
  });

  const receiptNumber = `REC-${new Date().getFullYear()}-${payment.id.slice(0, 6).toUpperCase()}`;
  const { data: receipt } = await supabase
    .from('receipts')
    .insert({ payment_id: payment.id, receipt_number: receiptNumber })
    .select()
    .single();

  return new Response(JSON.stringify({ payment, receipt }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
