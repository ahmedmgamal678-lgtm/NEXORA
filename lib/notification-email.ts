import { pool } from './db';

/**
 * Sends queued notification emails through the user's Google Apps Script web app.
 * In-app notifications remain available if email delivery is not configured.
 */
export async function enqueueAndDispatchNotificationEmails(userId: number) {
  const webhookUrl = process.env.NEXORA_EMAIL_WEBHOOK_URL;
  const webhookSecret = process.env.NEXORA_EMAIL_WEBHOOK_SECRET;
  if (!webhookUrl || !webhookSecret) return;

  await pool.query("update notification_email_outbox set status='pending',next_attempt_at=now() where status='sending' and created_at < now()-interval '5 minutes'");
  await pool.query(`
    insert into notification_email_outbox(notification_id,user_id,recipient,subject,body)
    select n.id,u.id,
      coalesce(nullif(case when u.role='admin' then $2 else '' end,''),u.email),
      n.title,n.message
    from notifications n join users u on u.id=n.user_id
    where n.user_id=$1 and u.active=true and u.email is not null and n.created_at > now()-interval '10 minutes'
    on conflict(notification_id) do nothing
  `, [userId, process.env.NOTIFICATION_TO_EMAIL ?? '']);

  for (let i = 0; i < 5; i++) {
    const client = await pool.connect();
    let item: any;
    try {
      await client.query('begin');
      const claimed = await client.query(`
        with candidate as (
          select id from notification_email_outbox
          where user_id=$1 and status='pending' and attempts<3 and next_attempt_at<=now()
          order by id for update skip locked limit 1
        )
        update notification_email_outbox o set status='sending',attempts=attempts+1
        from candidate where o.id=candidate.id
        returning o.id,o.recipient,o.subject,o.body,o.attempts
      `, [userId]);
      item = claimed.rows[0];
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally { client.release(); }
    if (!item) break;

    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: webhookSecret,
          subject: String(item.subject ?? 'NEXORA Notification'),
          message: String(item.body ?? ''),
        }),
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`Email webhook returned HTTP ${response.status}`);
      const result = await response.json() as { success?: boolean; error?: string };
      if (!result.success) throw new Error(result.error || 'Email webhook rejected the message');
      await pool.query("update notification_email_outbox set status='sent',sent_at=now(),last_error=null where id=$1", [item.id]);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Email delivery failed';
      await pool.query(`update notification_email_outbox set status=case when attempts>=3 then 'failed' else 'pending' end,
        next_attempt_at=now()+interval '5 minutes',last_error=$2 where id=$1`, [item.id, message]);
    }
  }
}
