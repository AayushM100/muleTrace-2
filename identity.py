"""Validate Neon-issued access tokens for the case archive."""
import os
import ssl
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import certifi
import jwt
from dotenv import dotenv_values
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

ENV = dotenv_values(Path(__file__).with_name(".env.local"))
BASE = (os.getenv("VITE_NEON_AUTH_URL") or ENV.get("VITE_NEON_AUTH_URL") or "").rstrip("/")
ORIGIN = "https://" + urlsplit(BASE).netloc
keys = jwt.PyJWKClient(
    BASE + "/.well-known/jwks.json", timeout=10,
    ssl_context=ssl.create_default_context(cafile=certifi.where()),
) if BASE.startswith("https://") else None
bearer = HTTPBearer(auto_error=False)


def investigator(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> UUID:
    unauthorized = HTTPException(401, "Sign in to access your cases.",
                                 headers={"WWW-Authenticate": "Bearer"})
    if not credentials:
        raise unauthorized
    if not keys:
        raise HTTPException(503, "Neon Auth is not configured.")
    try:
        token = credentials.credentials
        header = jwt.get_unverified_header(token)
        if header.get("alg") != "EdDSA" or not isinstance(header.get("kid"), str):
            raise unauthorized
        key = keys.get_signing_key(header["kid"])
        claims = jwt.decode(token, key.key, algorithms=["EdDSA"], issuer=ORIGIN,
                            audience=ORIGIN, options={"require": ["sub", "exp", "iat"]})
        return UUID(claims["sub"])
    except jwt.PyJWKClientConnectionError:
        raise HTTPException(503, "Cannot reach Neon Auth. Try again.") from None
    except (jwt.PyJWTError, ValueError, TypeError, AttributeError):
        raise unauthorized from None
