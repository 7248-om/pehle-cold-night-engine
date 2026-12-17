# SAM runs make from a copy of CodeUri. Ship only runtime sources and fixtures.
build-PreviewFunction build-ApiFunction build-IngestForecastFunction build-EvaluateNightFunction build-ConfirmAlertFunction build-ClaimBundleFunction build-VoiceFunction:
	mkdir -p "$(ARTIFACTS_DIR)/lambdas" "$(ARTIFACTS_DIR)/pehle_engine" "$(ARTIFACTS_DIR)/data"
	cp lambdas/*.py "$(ARTIFACTS_DIR)/lambdas/"
	cp src/pehle_engine/*.py "$(ARTIFACTS_DIR)/pehle_engine/"
	cp data/*.json "$(ARTIFACTS_DIR)/data/"
