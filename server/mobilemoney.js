/* JustePrix — paiement par Mobile Money (RDC) : M-Pesa (Vodacom),
 * Orange Money, Airtel Money, Afrimoney.
 * Deux modes :
 *  1) AGRÉGATEUR (recommandé) : OPTGateway ou CinetPay — clés côté serveur,
 *     commission uniquement sur paiements réussis, webhook d'activation.
 *  2) MANUEL (repli) : le commerçant paie au numéro affiché puis saisit son
 *     code de transaction ; l'administrateur valide.
 * Aucune clé API n'apparaît jamais dans le client. */

function gatewayConfigured() {
  return !!(process.env.MM_GATEWAY_URL && process.env.MM_GATEWAY_KEY && process.env.MM_GATEWAY_PROVIDER);
}

const OPERATORS = ['M-Pesa (Vodacom)', 'Orange Money', 'Airtel Money', 'Afrimoney'];

async function initPayment({ reference, amountCdf, phone, description }) {
  const provider = (process.env.MM_GATEWAY_PROVIDER || '').toLowerCase();
  const base = process.env.MM_GATEWAY_URL.replace(/\/+$/, '');
  const key = process.env.MM_GATEWAY_KEY;
  const publicUrl = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  let url, body, headers = { 'Content-Type': 'application/json' };

  if (provider === 'cinetpay') {
    url = base + '/v2/payment';
    body = {
      apikey: key,
      site_id: process.env.MM_GATEWAY_SITE_ID || '',
      transaction_id: reference,
      amount: amountCdf,
      currency: 'CDF',
      description,
      customer_phone_number: phone,
      channels: 'MOBILE_MONEY',
      return_url: publicUrl ? publicUrl + '/abonnement' : undefined,
      notify_url: publicUrl ? publicUrl + '/api/payment/webhook' : undefined,
    };
  } else { /* optgateway par défaut */
    url = base + '/v1/payments';
    headers.Authorization = 'Bearer ' + key;
    body = {
      amount: String(amountCdf),
      currency: 'CDF',
      method: 'mobile_money',
      reference,
      customer: { phone },
      description,
      callback_url: publicUrl ? publicUrl + '/api/payment/webhook' : undefined,
    };
  }

  const r = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error('passerelle HTTP ' + r.status);
  const data = await r.json();
  const d = data.data || data;
  const paymentId = d.payment_id || d.transaction_id || d.id || reference;
  const checkoutUrl = d.payment_url || d.checkout_url || d.redirect_url || null;
  return { paymentId: String(paymentId), checkoutUrl, raw: data };
}

module.exports = { enabled: gatewayConfigured, gatewayConfigured, initPayment, OPERATORS };
