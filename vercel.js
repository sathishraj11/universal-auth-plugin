"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
var v1_1 = require("@vercel/config/v1");
var apiOrigin = (0, v1_1.deploymentEnv)('API_ORIGIN');
exports.config = {
    framework: 'vite',
    installCommand: 'npm ci && npm ci --prefix web',
    buildCommand: 'npm --prefix web run build',
    outputDirectory: 'web/dist',
    rewrites: [
        v1_1.routes.rewrite('/api/(.*)', "".concat(apiOrigin, "/api/$1")),
        v1_1.routes.rewrite('/(.*)', '/index.html'),
    ],
};
