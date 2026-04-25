import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';

@Entity({ name: 'balances' })
@Index(['employeeId', 'locationId'], { unique: true })
export class BalanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text' })
  employeeId!: string;

  @Column({ type: 'text' })
  locationId!: string;

  @Column({ type: 'real' })
  availableDays!: number;

  @Column({ type: 'real' })
  reservedDays!: number;

  @VersionColumn()
  version!: number;

  @Column({ type: 'datetime', nullable: true })
  lastSyncedAt!: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}
