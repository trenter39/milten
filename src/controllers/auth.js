import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../config/db.js';
import { eq } from 'drizzle-orm';
import { users } from '../db/schema.js';
import { JWT_SECRET, JWT_EXPIRES_IN, NODE_ENV } from '../config/conf.js';
import {
    ok,
    created,
    noContent,
    badRequest,
    unauthorized,
    conflict,
    internalServerError,
} from '../utils/httpResponses.js';
import {
    validateRequiredFields,
    validateMaxLength,
    validateEmail,
    validatePassword,
} from '../utils/fieldValidator.js';

export function setAuthCookie(res, token) {
    const maxAge = 1000 * 60 * 60 * 24;
    res.cookie('token', token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: NODE_ENV === 'production',
        maxAge,
    });
}

export function clearAuthCookie(res) {
    res.clearCookie('token', {
        httpOnly: true,
        sameSite: 'lax',
        secure: NODE_ENV === 'production',
    });
}

export function createAuthToken(user) {
    return jwt.sign(
        {
            id: user.id,
            firstName: user.firstName ?? user.first_name,
            lastName: user.lastName ?? user.last_name,
            email: user.email,
            role: user.role,
        },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );
}

export async function register(req, res) {
    try {
        const missingFields = validateRequiredFields(req.body || {}, [
            'firstName',
            'lastName',
            'email',
            'password',
        ]);

        if (missingFields) return badRequest(res, missingFields);

        const { firstName, lastName, email, password } = req.body;
        const firstNameValue = firstName.trim();
        const lastNameValue = lastName.trim();
        const emailValue = email.trim();
        const lengthError = validateMaxLength(
            { firstName: firstNameValue, lastName: lastNameValue, email: emailValue },
            { firstName: 150, lastName: 150, email: 100 }
        );
        if (lengthError) return badRequest(res, lengthError);

        const emailError = validateEmail(emailValue);
        if (emailError) {
            return badRequest(res, emailError);
        }

        const passwordError = validatePassword(password);
        if (passwordError) {
            return badRequest(res, passwordError);
        }

        const existing = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
        if (existing.length) {
            return conflict(res, 'Email already exists');
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const [insertedUser] = await db
            .insert(users)
            .values({ firstName, lastName, email, passwordHash, role: 'user' })
            .$returningId();

        if (insertedUser.id === 1) {
            await db.update(users).set({ role: 'admin' }).where(eq(users.id, 1));
        }

        return created(res, {
            message: 'User registered sucessfully',
        });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function login(req, res) {
    try {
        const missingFields = validateRequiredFields(req.body || {}, ['email', 'password']);

        if (missingFields) return badRequest(res, missingFields);

        const { email, password } = req.body;
        const emailValue = email.trim();

        const emailError = validateEmail(emailValue);
        if (emailError) {
            return badRequest(res, emailError);
        }

        const rows = await db
            .select({
                id: users.id,
                firstName: users.firstName,
                lastName: users.lastName,
                email: users.email,
                passwordHash: users.passwordHash,
                role: users.role,
            })
            .from(users)
            .where(eq(users.email, email))
            .limit(1);

        if (!rows.length) return unauthorized(res, 'Invalid credentials');

        const user = rows[0];
        const valid = await bcrypt.compare(password, user.passwordHash);

        if (!valid) return unauthorized(res, 'Invalid credentials');

        const token = createAuthToken(user);
        setAuthCookie(res, token);

        ok(res, {
            message: 'Login successful',
            user: {
                id: user.id,
                firstName: user.firstName,
                lastName: user.lastName,
                email: user.email,
                role: user.role || 'user',
            },
        });
    } catch (err) {
        return internalServerError(res, err);
    }
}

export async function logout(req, res) {
    clearAuthCookie(res);
    return noContent(res);
}

export async function getCurrentUser(req, res) {
    if (!req.user) {
        return ok(res, { user: null });
    }

    return ok(res, {
        user: {
            id: req.user.id,
            firstName: req.user.firstName,
            lastName: req.user.lastName,
            email: req.user.email,
            role: req.user.role,
        },
    });
}
