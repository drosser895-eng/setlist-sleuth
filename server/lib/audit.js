/** Writes one line of the admin record. Pass the transaction the change itself runs in. */
export const audit = (tx, adminId, action, target, detail = {}) =>
  tx.query('insert into audit_log(admin_id, action, target, detail) values ($1,$2,$3,$4)', [adminId, action, target, detail]);
