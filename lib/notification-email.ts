import { pool } from './db';

/** Optional Resend delivery. In-app notifications remain available when email is not configured. */
export async function enqueueAndDispatchNotificationEmails(userId: number) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!apiKey || !from) return;

  await pool.query("update notification_email_outbox set status='pending',next_attempt_at=now() where status='sending' and created_at < now()-interval '5 minutes'");
  await pool.query(`
    insert into notification_email_outbox(notification_id,user_id,recipient,subject,body)
    select n.id,u.id,coalesce(nullif($2,''),u.email),n.title,n.message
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
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [item.recipient], subject: item.subject, text: item.body }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
      await pool.query("update notification_email_outbox set status='sent',sent_at=now(),last_error=null where id=$1", [item.id]);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Email delivery failed';
      await pool.query(`update notification_email_outbox set status=case when attempts>=3 then 'failed' else 'pending' end,
        next_attempt_at=now()+interval '5 minutes',last_error=$2 where id=$1`, [item.id, message]);
    }
  }
}
