define(['jquery'], function ($) {
  'use strict';
  return function DisfracesJulissaSalesbotProbe() {
    var self = this;
    var ACK = 'ENABLE_QA_AUTH_PROBE';
    var AUTH_PROBE_URL = 'https://bjfzbpyfnwshdkmdfxcn.supabase.co/functions/v1/kommo-cumpleanos-qa-auth-probe';
    function step(handlers) { return { question: handlers, require: [] }; }
    function positive(value) { return /^\d+$/.test(String(value || '')) && Number(value) > 0; }
    self.callbacks = {
      settings: function () { return true; }, init: function () { return true; },
      bind_actions: function () { return true; }, render: function () { return true; },
      destroy: function () { return true; }, onSave: function () { return true; },
      salesbotDesignerSettings: function ($body) {
        var exits = [{ code: 'probe_ready', title: 'Probe ready (no request)' }];
        if ($body && $body.find('[data-field-name="probe_url"]').length) {
          exits.push(
            { code: 'qa_auth_ok', title: 'QA_AUTH_OK (resumed)' },
            { code: 'qa_auth_fail', title: 'QA_AUTH_FAIL (unexpected callback data)' }
          );
        }
        return { exits: exits };
      },
      onSalesbotDesignerSave: function (_handlerCode, params) {
        if (_handlerCode === 'qa_capture_attempt') {
          if (params.qa_enable !== 'ENABLE_QA_CAPTURE_ATTEMPT' || !/^https:\/\//.test(params.qa_prepare_url || '') || !positive(params.qa_attempt_field_id) || !positive(params.qa_response_field_id) || !positive(params.qa_response_attempt_field_id)) return JSON.stringify([step([{ handler: 'exits', params: { value: 'probe_ready' } }])]);
          var attempt = Number(params.qa_attempt_field_id), response = Number(params.qa_response_field_id), responseAttempt = Number(params.qa_response_attempt_field_id);
          return JSON.stringify([step([{ handler: 'widget_request', params: { url: params.qa_prepare_url, data: { purpose: 'qa_prepare_attempt', lead_id: '{{lead.id}}' } } }]), { question: [{ handler: 'action', params: { name: 'set_custom_fields', params: { type: 2, custom_fields_id: attempt, value: '{{json.attempt_id}}' } } }, { handler: 'show', params: { type: 'text', value: 'QA técnica: responde A-29/02.' } }], answer: [{ handler: 'action', params: { name: 'set_custom_fields', params: { type: 2, custom_fields_id: response, value: '{{message_text}}' } } }, { handler: 'action', params: { name: 'set_custom_fields', params: { type: 2, custom_fields_id: responseAttempt, value: '{{lead.cf.' + attempt + '}}' } } }, { handler: 'exits', params: { value: 'probe_ready' } }], require: [] }]);
        }
        if (_handlerCode !== 'probe_action' || params.enable_request !== ACK || params.probe_url !== AUTH_PROBE_URL) {
          return JSON.stringify([step([{ handler: 'exits', params: { value: 'probe_ready' } }])]);
        }
        return JSON.stringify([
          step([
            {
              handler: 'widget_request',
              params: { url: params.probe_url, data: {
                purpose: 'disfraces_julissa_widget_compatibility_probe',
                lead_id: '{{lead.id}}', contact_id: '{{contact.id}}'
              }}
            },
            { handler: 'goto', params: { type: 'question', step: 1 } }
          ]),
          step([
            {
              handler: 'conditions',
              params: {
                logic: 'and',
                conditions: [
                  { term1: '{{json.status}}', term2: 'qa_auth_ok', operation: '=' },
                  { term1: '{{lead.id}}', term2: '65255419', operation: '=' }
                ],
                result: [{ handler: 'exits', params: { value: 'qa_auth_ok' } }]
              }
            },
            { handler: 'exits', params: { value: 'qa_auth_fail' } }
          ])
        ]);
      }
    };
    return self;
  };
});
