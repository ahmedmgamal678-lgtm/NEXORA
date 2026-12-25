import { pool } from './db';
import type { User } from './auth';
import { enqueueAndDispatchNotificationEmails } from './notification-email';

/** Create only deduplicated, actionable reminders. No customer-facing messages are sent. */
export async function refreshNotifications(user: User) {
  await pool.query(`
    insert into notifications(user_id,kind,title,message,href,dedupe_key)
    select t.assignee_id,
      case when t.due_date < current_date then 'task_overdue' else 'task_due' end,
      case when t.due_date < current_date then 'Task overdue' else 'Task due soon' end,
      t.title || ' · ' || p.name || ' · due ' || t.due_date::text,
      '/workspace/tasks', 'task:' || t.id || ':' || t.due_date::text
    from tasks t join projects p on p.id=t.project_id
    where t.assignee_id=$1 and t.done=false and t.archived_at is null
      and t.due_date is not null and t.due_date <= current_date + 2
    on conflict(user_id,dedupe_key) do nothing
  `, [user.id]);

  if (user.role === 'admin') {
    await pool.query(`
      insert into notifications(user_id,kind,title,message,href,dedupe_key)
      select $1,
        case when b.outstanding > 0 and b.due_on < current_date then 'invoice_overdue' else 'invoice_due' end,
        case when b.due_on < current_date then 'Invoice overdue' else 'Invoice due soon' end,
        b.number || ' · outstanding ' || coalesce((select value->>'currency' from app_settings where key='company'),'EGP') || ' ' || to_char(b.outstanding,'FM999,999,990.00') || ' · due ' || b.due_on::text,
        '/workspace/invoices', 'invoice:' || b.id || ':' || b.due_on::text
      from invoice_balances b
      where b.status='issued' and b.outstanding > 0 and b.due_on is not null
        and b.due_on <= current_date + 7
      on conflict(user_id,dedupe_key) do nothing
    `, [user.id]);
  }
  await enqueueAndDispatchNotificationEmails(user.id);
}
