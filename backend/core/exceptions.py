from rest_framework.views import exception_handler


def _extract_error_message(data) -> str:
    if isinstance(data, list) and data:
        return " ".join(str(item) for item in data)
    if isinstance(data, dict):
        parts = []
        for key, val in data.items():
            if isinstance(val, list) and val:
                msg = ", ".join(str(v) for v in val)
            else:
                msg = str(val)
            parts.append(msg if key == "non_field_errors" else f"{key}: {msg}")
        if parts:
            return "; ".join(parts)
    return "Validation or request error"


def custom_exception_handler(exc, context):
    """Return consistent API error payloads with correlation ID."""
    response = exception_handler(exc, context)
    if response is None:
        return None

    request = context.get("request")
    correlation_id = getattr(request, "correlation_id", None)

    code = getattr(exc, "default_code", "error")
    if isinstance(response.data, dict) and "detail" in response.data:
        detail = response.data["detail"]
        code = getattr(detail, "code", code)
        message = str(detail)
        details = None
    else:
        message = _extract_error_message(response.data)
        details = response.data

    response.data = {
        "error": {
            "code": str(code).upper(),
            "message": message,
            "correlation_id": correlation_id,
            "details": details,
        }
    }
    return response

