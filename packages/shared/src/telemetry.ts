import {
  context,
  ROOT_CONTEXT,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type Span,
  type TextMapGetter,
  type TextMapSetter,
} from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";

export interface TelemetryOptions {
  serviceName: string;
  environment: string;
  endpoint?: string;
  buildSha?: string;
}

const propagator = new W3CTraceContextPropagator();

const getter: TextMapGetter<Record<string, string>> = {
  get: (carrier, key) => carrier[key.toLowerCase()],
  keys: (carrier) => Object.keys(carrier),
};

const setter: TextMapSetter<Record<string, string>> = {
  set: (carrier, key, value) => {
    carrier[key.toLowerCase()] = value;
  },
};

let activeSdk: NodeSDK | undefined;

export function normalizeOtlpTraceUrl(endpoint: string): string {
  const url = new URL(endpoint);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("OTLP endpoint must use HTTP or HTTPS");
  }
  if (url.search || url.hash) {
    throw new Error("OTLP endpoint must not include a query or fragment");
  }
  if (url.pathname.replace(/\/+$/, "").endsWith("/v1/traces")) {
    return url.toString();
  }
  const basePath = url.pathname.replace(/\/+$/, "");
  url.pathname = `${basePath}/v1/traces`;
  return url.toString();
}

export function extractTraceparent(traceparent?: string): Context {
  if (!traceparent) {
    return ROOT_CONTEXT;
  }
  return propagator.extract(ROOT_CONTEXT, { traceparent }, getter);
}

export function injectTraceparent(
  activeContext: Context = context.active(),
): string | undefined {
  const carrier: Record<string, string> = {};
  propagator.inject(activeContext, carrier, setter);
  return carrier.traceparent;
}

export async function initializeTelemetry(
  options: TelemetryOptions,
): Promise<void> {
  if (activeSdk) {
    return;
  }

  const exporter = options.endpoint
    ? new OTLPTraceExporter({ url: normalizeOtlpTraceUrl(options.endpoint) })
    : undefined;
  const sdk = new NodeSDK({
    ...(exporter ? { traceExporter: exporter } : {}),
    resource: resourceFromAttributes({
      "service.name": options.serviceName,
      "deployment.environment.name": options.environment,
      ...(options.buildSha ? { "service.version": options.buildSha } : {}),
    }),
    textMapPropagator: propagator,
  });

  sdk.start();
  activeSdk = sdk;
}

export async function shutdownTelemetry(): Promise<void> {
  if (!activeSdk) {
    return;
  }
  const sdk = activeSdk;
  activeSdk = undefined;
  await sdk.shutdown();
}

export async function withSpan<T>(
  name: string,
  attributes: Attributes,
  operation: (span: Span) => T | Promise<T>,
): Promise<T> {
  const tracer = trace.getTracer("video.shared");
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await operation(span);
    } catch (error) {
      span.recordException(
        error instanceof Error ? error : new Error("Unknown operation error"),
      );
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}
