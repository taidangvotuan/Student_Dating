import type { Request, Response, NextFunction } from 'express';
import {
  StudentIdParamsSchema,
  UpdateInterestsSchema,
  UpdateLocationSchema,
  UpdatePreferencesSchema,
  UpdateProfileSchema,
} from './profile.schemas.js';
import { UpdatePrivacySchema } from './profile.privacy.js';
import * as ProfileService from './profile.service.js';
import * as DiscoveryService from '../discovery/discovery.service.js';

export async function getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const studentId = req.user!.id;
    const profile = await ProfileService.getProfile(studentId);
    res.status(200).json({
      status: 'success',
      data: profile,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const studentId = req.user!.id;
    const body = UpdateProfileSchema.parse(req.body);
    const updated = await ProfileService.updateProfile(studentId, body);
    res.status(200).json({
      status: 'success',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

export async function setInterests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const studentId = req.user!.id;
    const body = UpdateInterestsSchema.parse(req.body);
    const result = await ProfileService.setInterests(studentId, body);
    res.status(200).json({
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

// M13 / SEQ-18: cùng service với PUT /api/discovery/criteria.
export async function upsertPreferences(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const studentId = req.user!.id;
    const body = UpdatePreferencesSchema.parse(req.body);
    const preferences = await DiscoveryService.updateSearchCriteria(studentId, body);
    res.status(200).json({
      status: 'success',
      data: preferences,
    });
  } catch (err) {
    next(err);
  }
}

export async function listInterests(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const interests = await ProfileService.listInterests();
    res.status(200).json({
      status: 'success',
      data: interests,
    });
  } catch (err) {
    next(err);
  }
}

export async function setLocation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = UpdateLocationSchema.parse(req.body);
    const location = await ProfileService.setLocation(req.user!.id, body);
    res.status(200).json({ status: 'success', data: location });
  } catch (err) {
    next(err);
  }
}

export async function clearLocation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const location = await ProfileService.clearLocation(req.user!.id);
    res.status(200).json({ status: 'success', data: location });
  } catch (err) {
    next(err);
  }
}

export async function updatePrivacy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = UpdatePrivacySchema.parse(req.body);
    const settings = await ProfileService.updatePrivacy(req.user!.id, body);
    res.status(200).json({ status: 'success', data: settings });
  } catch (err) {
    next(err);
  }
}

export async function getPublicProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { studentId } = StudentIdParamsSchema.parse(req.params);
    const profile = await ProfileService.getPublicProfile(req.user!.id, studentId);
    res.status(200).json({ status: 'success', data: profile });
  } catch (err) {
    next(err);
  }
}
