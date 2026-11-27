import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddColorColumnOnTask1795787950744 implements MigrationInterface {
  name = 'AddColorColumnOnTask1795787950744';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD "color" character varying(9)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "color"`);
  }
}
