define(['jquery'], function ($) {
  'use strict';
  return function DisfracesJulissaSalesbotProbe() {
    var self = this;
    var ACK = 'ENABLE_WIDGET_REQUEST_PROBE';
    function step(handlers) { return { question: handlers, require: [] }; }
    function positive(value) { return /^\d+$/.test(String(value || '')) && Number(value) > 0; }
    self.callbacks = {
      settings: function () { return true; }, init: function () { return true; },
      bind_actions: function () { return true; }, render: function () { return true; },
      destroy: function () { return true; }, onSave: function () { return true; },
      salesbotDesignerSettings: function () {
        /*
         * The designer must know the same exit that onSalesbotDesignerSave
         * returns. No custom DOM is needed: manifest settings render normally.
         */
        return { exits: [{ code: 'probe_ready', title: 'Probe ready (no request)' }] };
      },
      onSalesbotDesignerSave: function (_handlerCode, params) {
        if (_handlerCode === 'qa_capture_attempt') {
          if (params.qa_enable !== 'ENABLE_QA_CAPTURE_ATTEMPT' || !/^https:\/\//.test(params.qa_prepare_url || '') || !positive(params.qa_attempt_field_id) || !positive(params.qa_response_field_id) || !positive(params.qa_response_attempt_field_id)) return JSON.stringify([step([{ handler: 'exits', params: { value: 'probe_ready' } }])]);
          var attempt = Number(params.qa_attempt_field_id), response = Number(params.qa_response_field_id), responseAttempt = Number(params.qa_response_attempt_field_id);
          return JSON.stringify([step([{ handler: 'widget_request', params: { url: params.qa_prepare_url, data: { purpose: 'qa_prepare_attempt', lead_id: '{{lead.id}}' } } }]), { question: [{ handler: 'action', params: { name: 'set_custom_fields', params: { type: 2, custom_fields_id: attempt, value: '{{json.attempt_id}}' } } }, { handler: 'show', params: { type: 'text', value: 'QA técnica: responde A-29/02.' } }], answer: [{ handler: 'action', params: { name: 'set_custom_fields', params: { type: 2, custom_fields_id: response, value: '{{message_text}}' } } }, { handler: 'action', params: { name: 'set_custom_fields', params: { type: 2, custom_fields_id: responseAttempt, value: '{{lead.cf.' + attempt + '}}' } } }, { handler: 'exits', params: { value: 'probe_ready' } }], require: [] }]);
        }
        if (params.enable_request !== ACK || !/^https:\/\//.test(params.probe_url || '')) {
          return JSON.stringify([step([{ handler: 'exits', params: { value: 'probe_ready' } }])]);
        }
        return JSON.stringify([step([{
          handler: 'widget_request',
          params: { url: params.probe_url, data: {
            purpose: 'disfraces_julissa_widget_compatibility_probe',
            lead_id: '{{lead.id}}', contact_id: '{{contact.id}}'
          }}
        }])]);
      }
    };
    return self;
  };
});
