import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
// import { eq } from 'drizzle-orm';
import * as schema from '../src/database/schema/index.js';

const connectionString = process.env.DATABASE_URL!;

const db = drizzle(connectionString);

async function main() {
  // const email = 'adeyinka@adehlabs.test';
  const res = await db.select().from(schema.tenants);
  // .where(eq(schema.user.email, email));
  console.log(res);
  // if (res) {
  //   const resu = await db
  //     .update(schema.user)
  //     .set({ username: 'adeyinka' })
  //     .where(eq(schema.user.email, email));
  //   console.log(resu);
  // }

  process.exit(0);
}

main();
