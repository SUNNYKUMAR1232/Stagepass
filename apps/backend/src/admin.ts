import { Database } from './database'
import { createAccount } from './accounts'

const db = new Database()
createAccount(
  db,
  {
    email: process.env.ADMIN_EMAIL,
    name: process.env.ADMIN_NAME,
    password: process.env.ADMIN_PASSWORD
  },
  'ADMIN'
)
  .then((user) => console.log('Created administrator', user.id))
  .catch(() => {
    console.error('Could not create administrator. Check inputs, email uniqueness and database.')
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
