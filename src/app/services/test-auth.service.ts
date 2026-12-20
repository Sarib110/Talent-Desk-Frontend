import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PortalIntegrationService } from './portal-integration.service';
import { environment } from '../../environments/environment';

export interface JwtRolePreset {
  name: string;
  roleList: string[];
  defaultEmail: string;
  defaultName: string;
}

export const ROLE_PRESETS: Record<string, JwtRolePreset> = {
  admin: {
    name: 'Admin',
    roleList: ['admin', 'recruiter', 'reviewer'],
    defaultEmail: 'sarah_admin@diyarme.com',
    defaultName: 'Sarah Admin',
  },
  recruiter: {
    name: 'Recruiter',
    roleList: ['recruiter'],
    defaultEmail: 'recruiter@diyarme.com',
    defaultName: 'HR Recruiter',
  },
  reviewer: {
    name: 'Reviewer',
    roleList: ['reviewer'],
    defaultEmail: 'reviewer@diyarme.com',
    defaultName: 'Hiring Reviewer',
  },
};

@Injectable({
  providedIn: 'root',
})
export class TestAuthService {
  private readonly DEFAULT_SECRET = (environment as any).jwtSecret || '';
  private readonly STORAGE_KEY = 'auth_token';
  private platformId = inject(PLATFORM_ID);
  private portalService = inject(PortalIntegrationService);

  async generateTestToken(
    roles: string[] = ['admin', 'recruiter', 'reviewer'],
    email = 'sarah_admin@diyarme.com',
    name = 'Sarah Admin',
    secret = this.DEFAULT_SECRET
  ): Promise<string> {
    if (!isPlatformBrowser(this.platformId)) return '';
    const effectiveSecret = secret || this.DEFAULT_SECRET;
    if (!effectiveSecret) return '';

    const header = this.base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      sub: email || 'test-user-123',
      user_id: email || 'test-user-123',
      userId: email || 'test-user-123',
      workspace_id: 'test-workspace',
      email,
      name,
      roles,
      iss: 'delve',
      aud: 'agent-ui',
      iat: now,
      exp: now + 30 * 24 * 60 * 60,
    };

    const payloadBase64 = this.base64UrlEncode(JSON.stringify(payload));
    const signatureInput = `${header}.${payloadBase64}`;

    const signature = await this.signHMAC(signatureInput, effectiveSecret);
    const signatureBase64 = this.base64UrlEncode(signature);

    const token = `${header}.${payloadBase64}.${signatureBase64}`;

    this.portalService.setToken(token);
    localStorage.setItem(this.STORAGE_KEY, token);

    return token;
  }

  private base64UrlEncode(data: string | Uint8Array): string {
    let base64: string;
    if (data instanceof Uint8Array) {
      let binary = '';
      for (let i = 0; i < data.byteLength; i++) {
        binary += String.fromCharCode(data[i]);
      }
      base64 = btoa(binary);
    } else {
      base64 = btoa(data);
    }
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  private async signHMAC(message: string, secret: string): Promise<Uint8Array> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(secret);
    const messageData = encoder.encode(message);

    const key = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const signature = await crypto.subtle.sign('HMAC', key, messageData);
    return new Uint8Array(signature);
  }

  setToken(token: string): void {
    this.portalService.setToken(token);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.STORAGE_KEY, token);
    }
  }

  clearToken(): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem(this.STORAGE_KEY);
    }
    this.portalService.setToken(null);
  }

  getToken(): string | null {
    const portalToken = this.portalService.getToken();
    if (portalToken) return portalToken;
    return isPlatformBrowser(this.platformId) ? localStorage.getItem(this.STORAGE_KEY) : null;
  }

  hasToken(): boolean {
    return !!this.getToken();
  }
}
