import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards
} from '@nestjs/common'
import { z } from 'zod'
import { AccessGuard, AdminGuard } from './auth'
import { EventRepository } from './event-repository'
import { creation, edits, filters, integer, parse } from './event-input'
import { CatalogCache } from './operations'

@Controller('api/events')
@UseGuards(AccessGuard)
export class EventsController {
  constructor(
    private events: EventRepository,
    private cache: CatalogCache
  ) {}

  @Post()
  @UseGuards(AdminGuard)
  async create(@Body() body: unknown) {
    return this.events.create(parse(creation, body))
  }

  @Get(['', 'search'])
  async list(@Query() input: unknown) {
    const params = parse(filters, input)
    return this.cache.read('list:' + JSON.stringify(params), () => this.events.search(params))
  }

  @Get('bounds')
  bounds() {
    return this.cache.read('bounds', () => this.events.bounds())
  }

  @Get(':id')
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.cache.read('event:' + id, () => this.events.detail(id))
  }

  @Put(':id')
  @UseGuards(AdminGuard)
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.events.update(id, parse(edits, body))
  }

  @Delete(':id')
  @UseGuards(AdminGuard)
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.remove(id)
  }

  @Post(':id/add-seats')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async add(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { seats } = parse(z.strictObject({ seats: integer.positive() }), body)
    return this.events.add(id, seats)
  }
}
