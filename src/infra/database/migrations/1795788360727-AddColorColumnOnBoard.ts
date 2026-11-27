import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddColorColumnOnBoard1795788360727 implements MigrationInterface {
  name = 'AddColorColumnOnBoard1795788360727';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "boards" ADD "color" character varying(9)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "boards" DROP COLUMN "color"`);
  }
}
