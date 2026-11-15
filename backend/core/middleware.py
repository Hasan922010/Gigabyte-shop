import uuid


class CorrelationIdMiddleware:
    """Attach a correlation ID to each request and echo it in the response header."""

    HEADER_NAME = "HTTP_X_CORRELATION_ID"
    RESPONSE_HEADER = "X-Correlation-ID"

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        correlation_id = request.META.get(self.HEADER_NAME) or uuid.uuid4().hex
        request.correlation_id = correlation_id
        response = self.get_response(request)
        response[self.RESPONSE_HEADER] = correlation_id
        return response

