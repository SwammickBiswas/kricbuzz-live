import { Injectable, Module } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, DatabaseModule } from '@app/database';

export interface Profile {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  blocked: boolean;
  version: number;
}

@Injectable()
export class Accounts {
  constructor(private readonly db: DatabaseService) {}
  // Parameterized PostgreSQL upsert. Only the local database controls disabled and role.
  async save(p: Profile) {
    const email = p.email?.trim().toLowerCase() || null;
    const blocked = p.blocked || !email;
    await this.db.$executeRaw`
 INSERT INTO "users" ("id","clerkId","email","name","imageUrl","clerkBlocked","clerkVersion","updatedAt")
 VALUES (${randomUUID()},${p.id},${email ?? p.id + '@pending.invalid'},${p.name},${p.image},${blocked},${BigInt(p.version)},NOW())
 ON CONFLICT ("clerkId") DO UPDATE SET
 "email"=EXCLUDED."email","name"=EXCLUDED."name","imageUrl"=EXCLUDED."imageUrl",
 "clerkBlocked"=EXCLUDED."clerkBlocked","clerkVersion"=EXCLUDED."clerkVersion","updatedAt"=NOW()
 WHERE "users"."deletedAt" IS NULL AND "users"."clerkVersion" < EXCLUDED."clerkVersion"`;
  }
  async remove(id: string) {
    await this.db.$executeRaw`
 INSERT INTO "users" ("id","clerkId","email","disabled","deletedAt","updatedAt")
 VALUES (${randomUUID()},${id},${id + '@deleted.invalid'},true,NOW(),NOW())
 ON CONFLICT ("clerkId") DO UPDATE SET
 "email"=EXCLUDED."email","name"=NULL,"imageUrl"=NULL,"disabled"=true,
 "role"='FAN',"deletedAt"=NOW(),"updatedAt"=NOW()
 WHERE "users"."deletedAt" IS NULL`;
  }
  find(clerkId: string) {
    return this.db.user.findUnique({
      where: { clerkId },
      select: {
        id: true,
        name: true,
        email: true,
        imageUrl: true,
        role: true,
        disabled: true,
        clerkBlocked: true,
        deletedAt: true,
      },
    });
  }
}
@Module({
  imports: [DatabaseModule],
  providers: [Accounts],
  exports: [Accounts],
})
export class AccountsModule {}
