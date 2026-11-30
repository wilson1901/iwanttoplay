import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CreateGroupSchema, GroupsQuerySchema } from '@juguemos/shared';
import { AuthUser, CurrentUser, OptionalUserGuard, VerifiedUserGuard } from '../auth/auth';
import { parse } from '../zod';
import { GroupsService } from './groups.service';

@Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  /** GET /groups?bbox=minLng,minLat,maxLng,maxLat&sport=futbol&day=hoy&level=intermedio&withSlots=true */
  @Get()
  @UseGuards(OptionalUserGuard)
  search(@Query() query: unknown, @CurrentUser() user?: AuthUser) {
    return this.groups.search(parse(GroupsQuerySchema, query), user?.id ?? null);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.groups.detail(id);
  }

  @Post()
  @UseGuards(VerifiedUserGuard)
  create(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    return this.groups.create(user.id, parse(CreateGroupSchema, body));
  }

  @Post(':id/join')
  @HttpCode(200)
  @UseGuards(VerifiedUserGuard)
  join(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.groups.join(id, user.id);
  }

  @Post(':id/leave')
  @HttpCode(200)
  @UseGuards(VerifiedUserGuard)
  leave(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.groups.leave(id, user.id);
  }
}
