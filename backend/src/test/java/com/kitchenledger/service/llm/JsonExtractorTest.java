package com.kitchenledger.service.llm;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class JsonExtractorTest {

    @Test
    void takesTheJsonOutOfFencesAndProse() {
        assertThat(JsonExtractor.extract("Sure!\n```json\n{\"a\": [1, {\"b\": \"}\"}]}\n```\nAnything else?"))
                .contains("{\"a\": [1, {\"b\": \"}\"}]}");
        assertThat(JsonExtractor.extract("\uFEFF[{\"title\":\"x\"}]")).contains("[{\"title\":\"x\"}]");
    }

    @Test
    void dropsAReasoningBlockThatMayHoldBraces() {
        assertThat(JsonExtractor.extract("<think>maybe {title} or [steps]?</think>\n{\"title\": \"Soup\"}"))
                .contains("{\"title\": \"Soup\"}");
    }

    @Test
    void reportsNothingWhenThereIsNoCompleteDocument() {
        assertThat(JsonExtractor.extract("no json here")).isEmpty();
        assertThat(JsonExtractor.extract("{\"title\": \"cut off")).isEmpty();
        assertThat(JsonExtractor.extract("{\"a\": [1}")).isEmpty();
    }
}
