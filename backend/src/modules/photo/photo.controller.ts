import type { NextFunction, Request, Response } from 'express';
import { AddPhotoSchema, PhotoParamsSchema } from './photo.schemas.js';
import * as PhotoService from './photo.service.js';

export function createPhotoController(
  service: Pick<typeof PhotoService, 'listPhotos' | 'addPhoto' | 'deletePhoto' | 'setAvatar'> = PhotoService
) {
  return {
    async listPhotos(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        res.status(200).json({ status: 'success', data: await service.listPhotos(req.user!.id) });
      } catch (error) {
        next(error);
      }
    },

    async addPhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const body = AddPhotoSchema.parse(req.body);
        res.status(201).json({ status: 'success', data: await service.addPhoto(req.user!.id, body) });
      } catch (error) {
        next(error);
      }
    },

    async deletePhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { photoId } = PhotoParamsSchema.parse(req.params);
        res.status(200).json({ status: 'success', data: await service.deletePhoto(req.user!.id, photoId) });
      } catch (error) {
        next(error);
      }
    },

    async setAvatar(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const { photoId } = PhotoParamsSchema.parse(req.params);
        res.status(200).json({ status: 'success', data: await service.setAvatar(req.user!.id, photoId) });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const { listPhotos, addPhoto, deletePhoto, setAvatar } = createPhotoController();
