import { Body, Controller, Headers, Param, Post } from '@nestjs/common';
import { CreatePendingTimeOffRequestDto } from './dto/create-pending-request.dto';
import { RequestsService } from './requests.service';

@Controller('time-off/requests')
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Post()
  async createPending(
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreatePendingTimeOffRequestDto,
  ) {
    const created = await this.requestsService.createPending({ idempotencyKey, dto: body });
    return {
      id: created.id,
      employeeId: created.employeeId,
      locationId: created.locationId,
      requestedDays: created.requestedDays,
      status: created.status,
      idempotencyKey: created.idempotencyKey,
      hcmReferenceId: created.hcmReferenceId,
      failureReason: created.failureReason,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  @Post(':id/approve')
  async approve(@Param('id') id: string) {
    const updated = await this.requestsService.approve(id);
    return updated;
  }

  @Post(':id/reject')
  async reject(@Param('id') id: string) {
    const updated = await this.requestsService.reject(id);
    return updated;
  }

  @Post(':id/cancel')
  async cancel(@Param('id') id: string) {
    const updated = await this.requestsService.cancel(id);
    return updated;
  }
}
