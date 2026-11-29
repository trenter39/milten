import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const baseUrl = process.env.BASE_URL || 'http://localhost:8080';
const testPassword = 'SecurityTestPassword1';

async function createTestUser() {
    const email = `security-check-${randomUUID()}@example.com`;
    const registrationResponse = await request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            firstName: 'Security',
            lastName: 'Check',
            email,
            password: testPassword,
        }),
    });
    assert.equal(
        registrationResponse.status,
        201,
        `Test user registration returned ${registrationResponse.status}`
    );

    const loginResponse = await request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: testPassword }),
    });
    assert.equal(loginResponse.status, 200, `Test user login returned ${loginResponse.status}`);

    const { user } = await loginResponse.json();
    assert.ok(Number.isSafeInteger(user?.id), 'Test user login response lacks a user ID');
    const setCookie = loginResponse.headers.get('set-cookie');
    assert.ok(setCookie, 'Test user login response lacks an authentication cookie');

    return {
        id: user.id,
        cookie: setCookie.split(';', 1)[0],
        password: testPassword,
    };
}

async function request(path, options = {}) {
    return fetch(new URL(path, baseUrl), options);
}

async function assertNoStackTrace(response, description) {
    const body = await response.text();
    assert.ok(
        !/(stack trace|at \w+ \(|node_modules|file:\/\/)/i.test(body),
        `${description} exposed implementation details`
    );
    return body;
}

async function testPublicProfileActivity() {
    const testUser = await createTestUser();

    async function updateVisibility(visibility) {
        const response = await request('/api/auth/me/activity-visibility', {
            method: 'PATCH',
            headers: {
                Cookie: testUser.cookie,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(visibility),
        });
        assert.equal(response.status, 200, `Visibility update returned ${response.status}`);
    }

    try {
        const profileResponse = await request(`/api/users/${testUser.id}`);
        assert.equal(profileResponse.status, 200, `Profile returned ${profileResponse.status}`);

        await updateVisibility({ likes: true, comments: true, bookmarks: true });
        for (const [activity, path] of [
            ['likes', `/api/users/${testUser.id}/likes`],
            ['bookmarks', `/api/users/${testUser.id}/bookmarks`],
        ]) {
            const response = await request(path);
            assert.equal(response.status, 200, `Public ${activity} returned ${response.status}`);

            const body = await response.json();
            assert.ok(Array.isArray(body[activity]), `Public ${activity} response lacks a list`);
            assert.ok(body.pagination, `Public ${activity} response lacks pagination`);
        }

        await updateVisibility({ likes: false, comments: true, bookmarks: true });
        const hiddenLikes = await request(`/api/users/${testUser.id}/likes`);
        assert.equal(hiddenLikes.status, 403, 'Hidden likes remained publicly accessible');
        const visibleBookmarks = await request(`/api/users/${testUser.id}/bookmarks`);
        assert.equal(visibleBookmarks.status, 200, 'Visible bookmarks were not public');

        await updateVisibility({ likes: false, comments: false, bookmarks: false });
        const hiddenProfileActivity = await request(`/api/users/${testUser.id}`);
        assert.equal(hiddenProfileActivity.status, 200);
        const hiddenProfileBody = await hiddenProfileActivity.json();
        assert.deepEqual(hiddenProfileBody.comments, [], 'Hidden comments were returned');
        for (const activity of ['likes', 'bookmarks']) {
            const response = await request(`/api/users/${testUser.id}/${activity}`);
            assert.equal(response.status, 403, `Global hide did not block ${activity}`);
        }
    } finally {
        const deleteResponse = await request('/api/auth/me', {
            method: 'DELETE',
            headers: {
                Cookie: testUser.cookie,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ previousPassword: testUser.password }),
        });
        assert.equal(
            deleteResponse.status,
            204,
            `Test user cleanup returned ${deleteResponse.status}`
        );
    }
}

async function testActivityVisibilityRequiresAuthentication() {
    const response = await request('/api/auth/me/activity-visibility', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            likes: false,
            comments: false,
            bookmarks: false,
        }),
    });

    assert.equal(
        response.status,
        401,
        `Unauthenticated visibility update returned ${response.status}`
    );
    await assertNoStackTrace(response, 'Activity visibility response');
}

async function testInjectionAndBoundaries() {
    const payloads = [
        { email: "' OR '1'='1", password: 'Password1' },
        { email: '<script>alert(1)</script>', password: 'Password1' },
        { email: `${'a'.repeat(300)}@example.com`, password: 'Password1' },
    ];

    for (const payload of payloads) {
        const response = await request('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });

        assert.equal(response.status, 400, `Injection payload returned ${response.status}`);
        await assertNoStackTrace(response, 'Injection response');
    }
}

async function testRateLimit() {
    let rateLimited = false;
    for (let attempt = 0; attempt < 105; attempt++) {
        const response = await request('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'invalid', password: 'invalid' }),
        });

        if (response.status === 429) {
            rateLimited = true;
            assert.ok(response.headers.get('retry-after'), '429 response lacks Retry-After');
            await assertNoStackTrace(response, 'Rate-limit response');
            break;
        }
    }

    assert.ok(rateLimited, '100+ login requests did not produce HTTP 429');
}

await testPublicProfileActivity();
await testActivityVisibilityRequiresAuthentication();
await testInjectionAndBoundaries();
await testRateLimit();
console.log(
    'OWASP API checks passed: public profile activity, private settings, injection, and rate limiting'
);
