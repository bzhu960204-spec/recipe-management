package com.kitchenledger.web.error;

import org.springframework.http.HttpStatus;

/**
 * A call to another service (the LLM) failed: unreachable (502), too slow (504), rejected our request
 * (502 with its reason), or cancelled by the user (409). The message is shown to the user as is.
 */
public class UpstreamException extends RuntimeException {

    private final HttpStatus status;

    public UpstreamException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
