import {
  BadRequestException, ConflictException, Controller, Get, NotFoundException, Param, Post, Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { openDatabase, Snapshot } from '../../libs/persistence/src/index.ts';
import {
  compareRevision, editScene, history, openScene, restore, RestoreCommand,
  RevisionConflict, RevisionMissing, snapshot, SnapshotCommand,
} from '../../libs/revisions/index.ts';
import { EditCommand, LockError } from '../../libs/scene/index.ts';

const manual = z.strictObject({ command: EditCommand, confirmation: z.string().optional() });

function respond<T>(operation: () => T) {
  try {
    return operation();
  } catch (error) {
    if (error instanceof RevisionMissing) throw new NotFoundException();
    if (error instanceof RevisionConflict) throw new ConflictException({ code: 'conflict', saved: error.saved });
    if (error instanceof LockError) throw new ConflictException({ code: 'locked', confirmation: error.confirmation });
    if (error instanceof z.ZodError) throw new BadRequestException();
    throw error;
  }
}

export function revisionController(db: ReturnType<typeof openDatabase>,
  requireAccount: (tx: Snapshot, req: FastifyRequest) => { id: string }) {
  function scope(tx: Snapshot, req: FastifyRequest, projectId: string) {
    return { ownerId: requireAccount(tx, req).id, projectId };
  }

  @Controller('projects/:projectId/scene')
  class RevisionController {
    @Get()
    open(@Req() req: FastifyRequest, @Param('projectId') project: string) {
      return respond(() => db.read(tx => openScene(tx, scope(tx, req, project))));
    }

    @Post('commands')
    edit(@Req() req: FastifyRequest, @Param('projectId') project: string) {
      return respond(() => db.write(tx => {
        const owner = scope(tx, req, project);
        const { command, confirmation } = manual.parse(req.body);
        return editScene(tx, owner, command, { actor: 'artist', confirmation });
      }));
    }

    @Get('history')
    list(@Req() req: FastifyRequest, @Param('projectId') project: string) {
      return respond(() => db.read(tx => history(tx, scope(tx, req, project))));
    }

    @Post('history')
    name(@Req() req: FastifyRequest, @Param('projectId') project: string) {
      return respond(() => db.write(tx => snapshot(tx, scope(tx, req, project), SnapshotCommand.parse(req.body))));
    }

    @Get('history/:revisionId')
    compare(@Req() req: FastifyRequest, @Param('projectId') project: string, @Param('revisionId') id: string) {
      return respond(() => db.read(tx => compareRevision(tx, scope(tx, req, project), id)));
    }

    @Post('restore')
    restore(@Req() req: FastifyRequest, @Param('projectId') project: string) {
      return respond(() => db.write(tx => restore(tx, scope(tx, req, project), RestoreCommand.parse(req.body))));
    }
  }
  return RevisionController;
}
