import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type TimeOffRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'FAILED';

@Entity({ name: 'time_off_requests' })
@Index(['employeeId', 'idempotencyKey'], { unique: true })
export class TimeOffRequestEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text' })
  employeeId!: string;

  @Column({ type: 'text' })
  locationId!: string;

  @Column({ type: 'real' })
  requestedDays!: number;

  @Column({ type: 'text' })
  status!: TimeOffRequestStatus;

  @Column({ type: 'text' })
  idempotencyKey!: string;

  @Column({ type: 'text', nullable: true })
  hcmReferenceId!: string | null;

  @Column({ type: 'text', nullable: true })
  failureReason!: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updatedAt!: Date;
}

