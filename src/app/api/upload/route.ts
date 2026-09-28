import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

type BucketRule = {
  maxBytes: number;
  /** MIME type -> safe extension. Allowed types per SETUP.md section 3. */
  types: Record<string, string>;
};

const MB = 1024 * 1024;

const BUCKET_RULES: Record<string, BucketRule> = {
  posters: {
    maxBytes: 8 * MB,
    types: {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/avif": "avif",
    },
  },
  avatars: {
    maxBytes: 2 * MB,
    types: {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    },
  },
  evidence: {
    maxBytes: 5 * MB,
    types: {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "application/pdf": "pdf",
    },
  },
};

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

/**
 * The declared MIME type is attacker-controlled; the first bytes are not.
 * Every allowed type must match its magic number.
 */
function matchesMagic(bytes: Uint8Array, mime: string): boolean {
  switch (mime) {
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png":
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case "image/webp":
      return ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP";
    case "image/avif":
      return (
        ascii(bytes, 4, 4) === "ftyp" &&
        (ascii(bytes, 0, 32).includes("avif") ||
          ascii(bytes, 0, 32).includes("avis"))
      );
    case "application/pdf":
      return ascii(bytes, 0, 5) === "%PDF-";
    default:
      return false;
  }
}

function reject(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

/**
 * Private-bucket upload endpoint (ARCHITECTURE.md section 7): authenticate,
 * re-validate MIME + magic bytes + size, then write under a random filename
 * namespaced by the caller's id. Compression happens client-side first.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return reject(401, "unauthorized");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reject(400, "invalid_form");
  }

  const bucketValue = form.get("bucket");
  const bucket = typeof bucketValue === "string" ? bucketValue : "";
  const rule = BUCKET_RULES[bucket];
  if (!rule) return reject(400, "invalid_bucket");

  const file = form.get("file");
  if (!(file instanceof File)) return reject(400, "missing_file");
  if (file.size === 0 || file.size > rule.maxBytes) {
    return reject(413, "file_too_large");
  }

  const ext = rule.types[file.type];
  if (!ext) return reject(415, "unsupported_type");

  const buffer = await file.arrayBuffer();
  if (!matchesMagic(new Uint8Array(buffer), file.type)) {
    return reject(415, "bad_content");
  }

  const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await createAdminClient()
    .storage.from(bucket)
    .upload(path, buffer, { contentType: file.type, upsert: false });
  if (error) return reject(502, "upload_failed");

  return NextResponse.json({ path }, { status: 201 });
}
