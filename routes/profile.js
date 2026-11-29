import express from 'express';
import { verifyTokenOptional } from '../config/auth.js';
import { getProfile } from '../controllers/profile.js';
import { getLikesByUser } from '../controllers/likes.js';
import { getBookmarksByUser } from '../controllers/bookmarks.js';

const router = express.Router();

router.get('/:userID', verifyTokenOptional, getProfile);
router.get('/:userID/likes', verifyTokenOptional, getLikesByUser);
router.get('/:userID/bookmarks', verifyTokenOptional, getBookmarksByUser);

export default router;
