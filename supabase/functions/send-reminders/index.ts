// send-reminders — rappels des evenements du calendrier (v2, 05/12/2026).
//
// Appelee par la tache cron « send-reminders-every-minute » (lundi au samedi,
// 8 h a 20 h au Maroc) SEULEMENT quand public.s33_rappels_dus() renvoie au
// moins un evenement : le serveur n'est plus reveille chaque minute pour rien
// (courriel de Supabase « Disk IO Budget », 04/12/2026).
//
// L'heure du rappel est calculee dans la base, a l'heure du Maroc. La v1 lisait
// l'heure de l'evenement comme une heure UTC et prevenait 1 h trop tard.
//
// Pour chaque evenement du :
//  1. on le reserve (reminder_sent_at, une seule fois : pas de doublon) ;
//  2. push aux participants (sinon au createur) ;
//  3. notification dans l'app (link_page 'calendar').
//
// Publique (verify_jwt false, cron n'envoie pas de jeton) : elle n'envoie que
// les rappels dus, rien d'autre ; aucune donnee n'est renvoyee.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'jsr:@supabase/supabase-js@2';

// Cle publique VAPID (publique par nature) ; la cle privee est un secret
const VAPID_PUBLIC_KEY = 'BM8EHs_PZIXvM4RzGr_HcnYJAsJPDg5AgE9rMVKi8-0hrLZKd68siyrb3MPIkw6j6upr5JEBb6ok8T-WweOxbas';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// 2026-12-05 -> 05/12/2026
function dateFr(d: string): string {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d || '');
}

Deno.serve(async () => {
  try {
    const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY');
    if (!VAPID_PRIVATE_KEY) throw new Error('VAPID_PRIVATE_KEY not set');
    webpush.setVapidDetails('mailto:contact@studio33.ma', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Evenements dont le rappel est du maintenant (heure du Maroc)
    const { data: events, error } = await supabase.rpc('s33_rappels_dus');
    if (error) throw error;

    let processed = 0;
    let pushes = 0;
    let notifs = 0;

    for (const ev of events || []) {
      // 1. Reserver : si un autre passage l'a deja pris, on saute
      const { data: pris, error: errPris } = await supabase
        .from('calendar_events')
        .update({ reminder_sent_at: new Date().toISOString() })
        .eq('id', ev.id)
        .is('reminder_sent_at', null)
        .select('id');
      if (errPris) { console.error('reservation', ev.id, errPris.message); continue; }
      if (!pris || !pris.length) continue;
      processed++;

      const titre = 'Rappel : ' + (ev.title || 'Événement');
      const corps = (ev.lieu ? ev.lieu + ' • ' : '') + dateFr(ev.date) + (ev.time_start ? ' à ' + ev.time_start : '');

      // Destinataires : participants, sinon le createur (par son nom)
      const cibles = new Set<string>();
      const att = Array.isArray(ev.attendee_user_ids) ? ev.attendee_user_ids : [];
      att.forEach((id: unknown) => { if (id != null && String(id)) cibles.add(String(id)); });
      if (cibles.size === 0 && ev.created_by) {
        const { data: subsCreateur } = await supabase
          .from('push_subscriptions')
          .select('user_id')
          .eq('user_name', ev.created_by);
        (subsCreateur || []).forEach((s: { user_id: string }) => { if (s.user_id) cibles.add(String(s.user_id)); });
      }
      if (cibles.size === 0) continue;

      // 2. Push
      const { data: subs } = await supabase
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth')
        .in('user_id', Array.from(cibles));
      const payload = JSON.stringify({ title: titre, body: corps, url: '/', tag: 'cal-event-' + ev.id });
      for (const sub of subs || []) {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
          pushes++;
        } catch (_) { /* abonnement perime : ignore */ }
      }

      // 3. Notification dans l'app (le titre est echappe a l'affichage)
      const lignes = Array.from(cibles).map((uid) => ({
        user_id: uid,
        type: 'event_reminder',
        title: '<span class="mi mi-sm">event</span> ' + titre,
        body: corps,
        read: false,
        link_page: 'calendar',
        link_id: String(ev.id),
      }));
      const { error: errNotif } = await supabase.from('notifications').insert(lignes);
      if (errNotif) console.error('notifications', ev.id, errNotif.message);
      else notifs += lignes.length;
    }

    return json({ scanned: (events || []).length, processed, pushes_sent: pushes, notifications: notifs });
  } catch (e) {
    console.error('send-reminders error:', e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
